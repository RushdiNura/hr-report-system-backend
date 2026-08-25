import Report from "../models/Report.js";
import { generateWord } from "../services/wordService.js";
import { saveSignatureImage } from "../services/signatureService.js";
import {
  uploadToCloudinary,
  getSignedUrl,
} from "../services/cloudinaryService.js";
import fs from "fs";
import path from "path";
// import { fileURLToPath } from "url";

// const __filename = fileURLToPath(import.meta.url);
// const __dirname = path.dirname(__filename);

// Shared aggregation used by both getStats and createReport, so "today /
// this month / total" numbers are always computed the same way and never
// require pulling the full reports collection into Node memory.
const computeStats = async () => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);

  const stats = await Report.aggregate([
    {
      $facet: {
        counts: [
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              today: {
                $sum: { $cond: [{ $gte: ["$createdAt", today] }, 1, 0] },
              },
              month: {
                $sum: { $cond: [{ $gte: ["$createdAt", monthStart] }, 1, 0] },
              },
            },
          },
        ],
        peopleSums: [
          {
            $group: {
              _id: null,
              totalPeople: {
                $sum: {
                  $cond: [
                    { $ifNull: ["$extractedTotal", false] },
                    "$extractedTotal",
                    { $sum: "$services.peopleServed" },
                  ],
                },
              },
              todayPeople: {
                $sum: {
                  $cond: [
                    { $gte: ["$createdAt", today] },
                    {
                      $cond: [
                        { $ifNull: ["$extractedTotal", false] },
                        "$extractedTotal",
                        { $sum: "$services.peopleServed" },
                      ],
                    },
                    0,
                  ],
                },
              },
              monthPeople: {
                $sum: {
                  $cond: [
                    { $gte: ["$createdAt", monthStart] },
                    {
                      $cond: [
                        { $ifNull: ["$extractedTotal", false] },
                        "$extractedTotal",
                        { $sum: "$services.peopleServed" },
                      ],
                    },
                    0,
                  ],
                },
              },
            },
          },
        ],
      },
    },
  ]);

  return {
    today: stats[0].counts[0]?.today || 0,
    month: stats[0].counts[0]?.month || 0,
    total: stats[0].counts[0]?.total || 0,
    todayPeople: stats[0].peopleSums[0]?.todayPeople || 0,
    monthPeople: stats[0].peopleSums[0]?.monthPeople || 0,
    totalPeople: stats[0].peopleSums[0]?.totalPeople || 0,
  };
};

export const createReport = async (req, res) => {
  let tempFilePath = null;

  try {
    // Validated + coerced by validate(createReportSchema) middleware:
    // services/extractedPeopleCounts are already real arrays, extractedTotal
    // is already a number (or undefined), not raw form-data strings.
    const {
      coordinatorName,
      coordinatorDate,
      signature,
      services: parsedServices,
      extractedTotal,
      extractedPeopleCounts,
    } = req.body;

    // Save signature image (kept local - it's small)
    let signatureFileName = null;
    if (signature && signature.startsWith("data:image")) {
      signatureFileName = await saveSignatureImage(signature);
    }

    // Generate Word document locally first
    const tempFileName = `Gabaasaa_${Date.now()}.docx`;
    tempFilePath = await generateWord(
      {
        coordinatorName,
        coordinatorDate,
        signatureImagePath: signatureFileName
          ? path.join(process.cwd(), "uploads", "signatures", signatureFileName)
          : null,
        services: parsedServices,
      },
      tempFileName,
    );

    // Read the generated file into buffer
    const fileBuffer = fs.readFileSync(tempFilePath);

    // Upload to Cloudinary
    const cloudinaryResult = await uploadToCloudinary(
      fileBuffer,
      tempFileName,
      "hr-reports-p1",
    );

    // Delete temporary file
    fs.unlinkSync(tempFilePath);
    tempFilePath = null;

    // Handle uploaded file if present
    let uploadedFileUrl = null;
    if (req.file) {
      const userFileBuffer = fs.readFileSync(req.file.path);
      const userFileResult = await uploadToCloudinary(
        userFileBuffer,
        req.file.originalname,
        "hr-reports-p1/user-uploads",
      );
      uploadedFileUrl = userFileResult.secure_url;
      fs.unlinkSync(req.file.path);
    }

    // Save to database with Cloudinary URLs. extractedTotal/
    // extractedPeopleCounts come from documents where a head uploaded a
    // pre-filled file instead of typing services in individually — these
    // were previously accepted from the client but silently never saved,
    // which meant those reports always counted as 0 people served in stats.
    const report = await Report.create({
      coordinatorName,
      coordinatorDate,
      signature,
      services: parsedServices,
      createdBy: req.user.id,
      qindeessaa: req.user.qindeessaa,
      signatureImage: signatureFileName,
      generatedFileUrl: cloudinaryResult.secure_url,
      generatedFilePublicId: cloudinaryResult.public_id,
      uploadedFileUrl: uploadedFileUrl,
      extractedTotal: extractedTotal ?? null,
      extractedPeopleCounts: extractedPeopleCounts ?? [],
    });

    // Get populated report to send via socket
    const populatedReport = await Report.findById(report._id).populate(
      "createdBy",
      "name qindeessaa",
    );

    const reportObj = populatedReport.toObject();
    if (reportObj.generatedFilePublicId) {
      reportObj.downloadUrl = getSignedUrl(
        reportObj.generatedFilePublicId,
        3600,
      );
    }

    // Reuse the same aggregation getStats uses instead of loading every
    // report row into memory on every submission.
    const stats = await computeStats();

    const io = req.app.get("io");
    if (io) {
      io.emit("newReport", reportObj);
      io.emit("statsUpdated", stats);
    }

    res.status(201).json(reportObj);
  } catch (e) {
    console.error("Error creating report:", e);
    // Best-effort cleanup if we failed after generating the temp file but
    // before we got a chance to delete it above.
    if (tempFilePath) {
      fs.unlink(tempFilePath, () => {});
    }
    res.status(500).json({
      message: "We couldn't save your report. Please try again.",
    });
  }
};

export const getReports = async (req, res, next) => {
  try {
    // Pagination: defaults to a reasonable page size so the dashboard never
    // has to load the entire reports collection at once. Callers that
    // genuinely need everything (e.g. future export tooling) can still pass
    // a larger explicit limit.
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(
      Math.max(parseInt(req.query.limit, 10) || 50, 1),
      200,
    );
    const skip = (page - 1) * limit;

    const [reports, total] = await Promise.all([
      Report.find()
        .populate("createdBy", "name qindeessaa")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Report.countDocuments(),
    ]);

    const reportsWithUrls = reports.map((report) => {
      const reportObj = report.toObject();
      if (reportObj.generatedFilePublicId) {
        reportObj.downloadUrl = getSignedUrl(
          reportObj.generatedFilePublicId,
          3600,
        );
      }
      return reportObj;
    });

    res.json({
      data: reportsWithUrls,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(Math.ceil(total / limit), 1),
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getStats = async (req, res, next) => {
  try {
    const stats = await computeStats();
    res.json(stats);
  } catch (e) {
    next(e);
  }
};

// Per-head breakdown for the HR "Head Management" screen. Computed via
// aggregation rather than by loading every report into Node and grouping
// it in JS — the client used to do exactly that with an unpaginated
// GET /reports call, which stopped working once /reports was paginated.
export const getHeadStats = async (req, res, next) => {
  try {
    const results = await Report.aggregate([
      {
        $addFields: {
          reportPeopleTotal: {
            $cond: [
              { $ifNull: ["$extractedTotal", false] },
              "$extractedTotal",
              { $sum: "$services.peopleServed" },
            ],
          },
        },
      },
      {
        $group: {
          _id: "$createdBy",
          reportCount: { $sum: 1 },
          totalPeople: { $sum: "$reportPeopleTotal" },
          lastReport: { $max: "$createdAt" },
        },
      },
    ]);

    const byHeadId = {};
    for (const r of results) {
      byHeadId[r._id?.toString()] = {
        reportCount: r.reportCount,
        totalPeople: r.totalPeople,
        lastReport: r.lastReport,
      };
    }

    res.json(byHeadId);
  } catch (e) {
    next(e);
  }
};



// import Report from "../models/Report.js";
// import { generateWord } from "../services/wordService.js";
// import { saveSignatureImage } from "../services/signatureService.js";
// import fs from "fs";
// import path from "path";
// import { UPLOAD_DIR } from "../utils/uploadPath.js";

// const REPORTS_DIR = path.join(UPLOAD_DIR, "reports");
// if (!fs.existsSync(REPORTS_DIR)) {
//   fs.mkdirSync(REPORTS_DIR, { recursive: true });
// }

// // Shared aggregation used by both getStats and createReport, so "today /
// // this month / total" numbers are always computed the same way and never
// // require pulling the full reports collection into Node memory.
// const computeStats = async () => {
//   const today = new Date();
//   today.setHours(0, 0, 0, 0);
//   const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);

//   const stats = await Report.aggregate([
//     {
//       $facet: {
//         counts: [
//           {
//             $group: {
//               _id: null,
//               total: { $sum: 1 },
//               today: {
//                 $sum: { $cond: [{ $gte: ["$createdAt", today] }, 1, 0] },
//               },
//               month: {
//                 $sum: { $cond: [{ $gte: ["$createdAt", monthStart] }, 1, 0] },
//               },
//             },
//           },
//         ],
//         peopleSums: [
//           {
//             $group: {
//               _id: null,
//               totalPeople: {
//                 $sum: {
//                   $cond: [
//                     { $ifNull: ["$extractedTotal", false] },
//                     "$extractedTotal",
//                     { $sum: "$services.peopleServed" },
//                   ],
//                 },
//               },
//               todayPeople: {
//                 $sum: {
//                   $cond: [
//                     { $gte: ["$createdAt", today] },
//                     {
//                       $cond: [
//                         { $ifNull: ["$extractedTotal", false] },
//                         "$extractedTotal",
//                         { $sum: "$services.peopleServed" },
//                       ],
//                     },
//                     0,
//                   ],
//                 },
//               },
//               monthPeople: {
//                 $sum: {
//                   $cond: [
//                     { $gte: ["$createdAt", monthStart] },
//                     {
//                       $cond: [
//                         { $ifNull: ["$extractedTotal", false] },
//                         "$extractedTotal",
//                         { $sum: "$services.peopleServed" },
//                       ],
//                     },
//                     0,
//                   ],
//                 },
//               },
//             },
//           },
//         ],
//       },
//     },
//   ]);

//   return {
//     today: stats[0].counts[0]?.today || 0,
//     month: stats[0].counts[0]?.month || 0,
//     total: stats[0].counts[0]?.total || 0,
//     todayPeople: stats[0].peopleSums[0]?.todayPeople || 0,
//     monthPeople: stats[0].peopleSums[0]?.monthPeople || 0,
//     totalPeople: stats[0].peopleSums[0]?.totalPeople || 0,
//   };
// };

// // Builds the download URL a browser can fetch (with an auth header) to get
// // the actual .docx bytes. Served from this app's own disk — see
// // downloadReport below — rather than Cloudinary, since Cloudinary accounts
// // commonly restrict/disable raw (non-image) file uploads by default and
// // re-enabling that requires contacting their support.
// const buildDownloadUrl = (req, reportId) =>
//   `${req.protocol}://${req.get("host")}/api/reports/${reportId}/download`;

// export const createReport = async (req, res) => {
//   let tempFilePath = null;

//   try {
//     // Validated + coerced by validate(createReportSchema) middleware:
//     // services/extractedPeopleCounts are already real arrays, extractedTotal
//     // is already a number (or undefined), not raw form-data strings.
//     const {
//       coordinatorName,
//       coordinatorDate,
//       signature,
//       services: parsedServices,
//       extractedTotal,
//       extractedPeopleCounts,
//     } = req.body;

//     // Save signature image (kept local - it's small)
//     let signatureFileName = null;
//     if (signature && signature.startsWith("data:image")) {
//       signatureFileName = await saveSignatureImage(signature);
//     }

//     // Generate the Word document into a temp location first...
//     const tempFileName = `Gabaasaa_${Date.now()}.docx`;
//     tempFilePath = await generateWord(
//       {
//         coordinatorName,
//         coordinatorDate,
//         signatureImagePath: signatureFileName
//           ? path.join(process.cwd(), "uploads", "signatures", signatureFileName)
//           : null,
//         services: parsedServices,
//       },
//       tempFileName,
//     );

//     // ...then move it into permanent storage under uploads/reports/. This
//     // app stores generated reports and attachments on its own disk rather
//     // than a third-party file host — see buildDownloadUrl's comment above
//     // for why. Note: on hosts with an ephemeral filesystem (e.g. Render's
//     // free tier resets disk on every redeploy), these files won't survive
//     // a redeploy — fine for local dev, worth revisiting storage strategy
//     // (persistent disk, S3, or a Cloudinary account with raw uploads
//     // enabled) before a real production launch.
//     const finalFilePath = path.join(REPORTS_DIR, tempFileName);
//     fs.renameSync(tempFilePath, finalFilePath);
//     tempFilePath = null;

//     // Handle uploaded attachment, if present — multer already saved it to
//     // disk (see reportRoutes.js); we just keep it instead of deleting it.
//     let uploadedFileName = null;
//     if (req.file) {
//       uploadedFileName = req.file.filename;
//     }

//     const report = await Report.create({
//       coordinatorName,
//       coordinatorDate,
//       signature,
//       services: parsedServices,
//       createdBy: req.user.id,
//       qindeessaa: req.user.qindeessaa,
//       signatureImage: signatureFileName,
//       generatedFileName: tempFileName,
//       uploadedFileName,
//       extractedTotal: extractedTotal ?? null,
//       extractedPeopleCounts: extractedPeopleCounts ?? [],
//     });

//     // Get populated report to send via socket
//     const populatedReport = await Report.findById(report._id).populate(
//       "createdBy",
//       "name qindeessaa",
//     );

//     const reportObj = populatedReport.toObject();
//     reportObj.generatedFileUrl = buildDownloadUrl(req, report._id);

//     // Reuse the same aggregation getStats uses instead of loading every
//     // report row into memory on every submission.
//     const stats = await computeStats();

//     const io = req.app.get("io");
//     if (io) {
//       io.emit("newReport", reportObj);
//       io.emit("statsUpdated", stats);
//     }

//     res.status(201).json(reportObj);
//   } catch (e) {
//     console.error("Error creating report:", e);
//     // Best-effort cleanup if we failed after generating the temp file but
//     // before we got a chance to move it into permanent storage.
//     if (tempFilePath) {
//       fs.unlink(tempFilePath, () => {});
//     }

//     res.status(500).json({
//       message: "We couldn't save your report. Please try again.",
//     });
//   }
// };

// export const getReports = async (req, res, next) => {
//   try {
//     // Pagination: defaults to a reasonable page size so the dashboard never
//     // has to load the entire reports collection at once. Callers that
//     // genuinely need everything (e.g. future export tooling) can still pass
//     // a larger explicit limit.
//     const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
//     const limit = Math.min(
//       Math.max(parseInt(req.query.limit, 10) || 50, 1),
//       200,
//     );
//     const skip = (page - 1) * limit;

//     const [reports, total] = await Promise.all([
//       Report.find()
//         .populate("createdBy", "name qindeessaa")
//         .sort({ createdAt: -1 })
//         .skip(skip)
//         .limit(limit),
//       Report.countDocuments(),
//     ]);

//     const reportsWithUrls = reports.map((report) => {
//       const reportObj = report.toObject();
//       if (reportObj.generatedFileName) {
//         reportObj.generatedFileUrl = buildDownloadUrl(req, reportObj._id);
//       }
//       return reportObj;
//     });

//     res.json({
//       data: reportsWithUrls,
//       pagination: {
//         page,
//         limit,
//         total,
//         totalPages: Math.max(Math.ceil(total / limit), 1),
//       },
//     });
//   } catch (error) {
//     next(error);
//   }
// };

// // Streams a previously generated report's .docx file. Local-disk
// // equivalent of what a Cloudinary signed URL used to do — HR can download
// // any report, a head can only download their own.
// export const downloadReport = async (req, res, next) => {
//   try {
//     const report = await Report.findById(req.params.id);

//     if (!report || !report.generatedFileName) {
//       return res.status(404).json({ message: "Report file not found." });
//     }

//     const isOwner = report.createdBy?.toString() === req.user.id;
//     if (req.user.role !== "hr" && !isOwner) {
//       return res.status(403).json({ message: "Forbidden" });
//     }

//     const filePath = path.join(REPORTS_DIR, report.generatedFileName);
//     if (!fs.existsSync(filePath)) {
//       return res.status(404).json({
//         message: "This report's file is no longer available on the server.",
//       });
//     }

//     res.download(filePath, report.generatedFileName);
//   } catch (error) {
//     next(error);
//   }
// };

// export const getStats = async (req, res, next) => {
//   try {
//     const stats = await computeStats();
//     res.json(stats);
//   } catch (e) {
//     next(e);
//   }
// };

// // Per-head breakdown for the HR "Head Management" screen. Computed via
// // aggregation rather than by loading every report into Node and grouping
// // it in JS — the client used to do exactly that with an unpaginated
// // GET /reports call, which stopped working once /reports was paginated.
// export const getHeadStats = async (req, res, next) => {
//   try {
//     const results = await Report.aggregate([
//       {
//         $addFields: {
//           reportPeopleTotal: {
//             $cond: [
//               { $ifNull: ["$extractedTotal", false] },
//               "$extractedTotal",
//               { $sum: "$services.peopleServed" },
//             ],
//           },
//         },
//       },
//       {
//         $group: {
//           _id: "$createdBy",
//           reportCount: { $sum: 1 },
//           totalPeople: { $sum: "$reportPeopleTotal" },
//           lastReport: { $max: "$createdAt" },
//         },
//       },
//     ]);

//     const byHeadId = {};
//     for (const r of results) {
//       byHeadId[r._id?.toString()] = {
//         reportCount: r.reportCount,
//         totalPeople: r.totalPeople,
//         lastReport: r.lastReport,
//       };
//     }

//     res.json(byHeadId);
//   } catch (e) {
//     next(e);
//   }
// };