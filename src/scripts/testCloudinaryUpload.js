// Standalone diagnostic — isolates whether Cloudinary raw-file uploads work
// at all with your current credentials, independent of the rest of the app.
// Prints the FULL error object, since the app's error handler only sees a
// summarized { message, http_code, name } shape that hides Cloudinary's
// actual reason text.
//
// Usage: node src/scripts/testCloudinaryUpload.js

import { v2 as cloudinary } from "cloudinary";
import streamifier from "streamifier";
import dotenv from "dotenv";

dotenv.config();

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

console.log("Using cloud_name:", process.env.CLOUDINARY_CLOUD_NAME);
console.log("Using api_key:", process.env.CLOUDINARY_API_KEY);
console.log(
  "api_secret set:",
  process.env.CLOUDINARY_API_SECRET
    ? `yes (${process.env.CLOUDINARY_API_SECRET.length} chars)`
    : "NO - MISSING",
);
console.log("");

const dummyBuffer = Buffer.from("This is a test raw file upload.", "utf-8");

const uploadTest = (label, options) =>
  new Promise((resolve) => {
    console.log(`--- Attempting: ${label} ---`);
    const stream = cloudinary.uploader.upload_stream(
      options,
      (error, result) => {
        if (error) {
          console.log(`❌ FAILED: ${label}`);
          console.log(JSON.stringify(error, null, 2));
        } else {
          console.log(`✅ SUCCESS: ${label}`);
          console.log("URL:", result.secure_url);
          // Clean up the test file so it doesn't clutter your Cloudinary account
          cloudinary.uploader.destroy(
            result.public_id,
            { resource_type: options.resource_type || "image" },
            () => {},
          );
        }
        console.log("");
        resolve();
      },
    );
    streamifier.createReadStream(dummyBuffer).pipe(stream);
  });

const run = async () => {
  // Test 1: a plain image-type upload — confirms credentials work at all
  await uploadTest("image upload (sanity check)", {
    folder: "diagnostic-test",
    resource_type: "image",
  });

  // Test 2: the actual raw upload this app depends on for .docx reports
  await uploadTest("raw file upload (what the app actually needs)", {
    folder: "diagnostic-test",
    resource_type: "raw",
    public_id: "diagnostic-test-file",
  });
};

run();
