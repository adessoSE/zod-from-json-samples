#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const glob = require("glob");
const { z } = require("zod");

/**
 * Recursively merge two objects to create a common structure.
 * Fields that are missing in one schema but present in another are marked as optional.
 * Fields that are consistently null are treated as strings.
 */
function mergeSchemas(schema1, schema2) {
  if (Array.isArray(schema1) && Array.isArray(schema2)) {
    return [...new Set([...schema1, ...schema2])];
  } else if (
    typeof schema1 === "object" &&
    schema1 !== null &&
    typeof schema2 === "object" &&
    schema2 !== null
  ) {
    const merged = { ...schema1 };
    for (const key in schema2) {
      if (key in merged) {
        merged[key] = mergeSchemas(merged[key], schema2[key]);
      } else {
        merged[key] = { type: schema2[key], optional: true };
      }
    }
    for (const key in schema1) {
      if (!(key in schema2)) {
        merged[key] = { type: schema1[key], optional: true };
      }
    }
    return merged;
  }
  if (schema1 === null && schema2 === null) {
    // If both values are null, fallback to string
    return { type: "string", optional: true };
  }
  if (schema1 === null || schema2 === null) {
    return { type: schema1 || schema2 || "string", optional: true };
  }
  return schema1 === schema2
    ? schema1
    : { type: [schema1, schema2], optional: true };
}

/**
 * Generate a Zod schema as a string from a JSON object.
 */
function generateZodSchema(json) {
  if (Array.isArray(json)) {
    return `z.array(${generateZodSchema(json[0] || {})})`;
  } else if (typeof json === "object" && json !== null) {
    const shape = Object.entries(json)
      .map(([key, value]) => {
        const isOptional = value && value.optional;
        const type = generateZodSchema(value?.type || value);
        return `${key}: ${isOptional ? `${type}.optional()` : type}`;
      })
      .join(",\n  ");
    return `z.object({\n  ${shape}\n})`;
  } else if (typeof json === "string") {
    return "z.string()";
  } else if (typeof json === "number") {
    return "z.number()";
  } else if (typeof json === "boolean") {
    return "z.boolean()";
  } else if (json === null) {
    return "z.string()"; // Fallback to string for null values
  }
  return "z.any()";
}

/**
 * Count the total number of attributes in a JSON object.
 */
function countAttributes(json) {
  if (Array.isArray(json)) {
    return countAttributes(json[0] || {});
  } else if (typeof json === "object" && json !== null) {
    return Object.keys(json).reduce(
      (sum, key) => sum + countAttributes(json[key]),
      Object.keys(json).length
    );
  }
  return 0;
}

/**
 * Main function to process files and generate a common Zod schema.
 */
function main(pattern) {
  console.log("Starting schema generation...");
  console.log(`Looking for files matching pattern: ${pattern}`);

  const files = glob.sync(pattern);
  if (files.length === 0) {
    console.error("No files matched the pattern:", pattern);
    process.exit(1);
  }

  console.log(`Found ${files.length} JSON file(s) to process.`);

  let commonSchema = null;
  let totalAttributes = 0;

  files.forEach((file) => {
    console.log(`Processing file: ${file}`);
    const content = fs.readFileSync(file, "utf-8");
    const json = JSON.parse(content);

    const fileAttributes = countAttributes(json);
    totalAttributes += fileAttributes;
    console.log(`  Detected ${fileAttributes} attribute(s) in ${file}.`);

    if (commonSchema === null) {
      commonSchema = json;
    } else {
      commonSchema = mergeSchemas(commonSchema, json);
    }
  });

  const zodSchemaCode = `const { z } = require("zod");\n\nconst schema = ${generateZodSchema(
    commonSchema
  )};\n\nmodule.exports = schema;\n`;

  // Write the schema to a file
  const outputPath = path.join(process.cwd(), "schema.js");
  fs.writeFileSync(outputPath, zodSchemaCode, "utf-8");

  console.log("\nSchema generation complete!");
  console.log(`  Total JSON files processed: ${files.length}`);
  console.log(`  Total attributes detected: ${totalAttributes}`);
  console.log(`  Zod schema written to: ${outputPath}`);
}

// Run the script with the provided pattern
const pattern = process.argv[2];
if (!pattern) {
  console.error("Usage: node myscript.js <file-pattern>");
  process.exit(1);
}

main(pattern);
