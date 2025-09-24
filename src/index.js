#!/usr/bin/env node

const fs = require("fs");
const path = require("path");
const glob = require("glob");
const { z } = require("zod");

/**
 * Infers a standardized type descriptor from a raw JSON value,
 * including capturing the value as an initial example.
 */
function inferType(value) {
  if (value === null) return { type: "null", examples: [] };

  if (Array.isArray(value)) {
    const elementTypes = value.map(inferType);
    const mergedElementType =
      elementTypes.length > 0
        ? elementTypes.reduce(mergeSchemas)
        : { type: "any" };
    return { type: "array", of: mergedElementType };
  }

  if (typeof value === "object" && value !== null) {
    const shape = {};
    for (const key in value) {
      shape[key] = inferType(value[key]);
    }
    return { type: "object", shape };
  }

  return { type: typeof value, examples: [value] };
}

/**
 * Recursively merges two standardized type descriptors into one,
 * including aggregating and filtering examples.
 */
function mergeSchemas(type1, type2) {
  if (JSON.stringify(type1) === JSON.stringify(type2)) return type1;

  let mergedCoreType;

  if (type1.type === "any") mergedCoreType = type2;
  else if (type2.type === "any") mergedCoreType = type1;
  else if (type1.type === "null") mergedCoreType = type2;
  else if (type2.type === "null") mergedCoreType = type1;
  else if (type1.type === "array" && type2.type === "array") {
    mergedCoreType = { type: "array", of: mergeSchemas(type1.of, type2.of) };
  } else if (type1.type === "object" && type2.type === "object") {
    const shape = {};
    const allKeys = [
      ...new Set([...Object.keys(type1.shape), ...Object.keys(type2.shape)]),
    ];
    allKeys.forEach((key) => {
      const field1 = type1.shape[key];
      const field2 = type2.shape[key];
      if (field1 && field2) {
        shape[key] = mergeSchemas(field1, field2);
      } else if (field1) {
        shape[key] = { ...field1, isOptional: true };
      } else {
        shape[key] = { ...field2, isOptional: true };
      }
    });
    mergedCoreType = { type: "object", shape };
  } else if (type1.type === type2.type) {
    mergedCoreType = type1;
  } else {
    const unionTypes = [];
    [type1, type2].forEach((t) => {
      if (t.type === "union") unionTypes.push(...t.of);
      else if (t.type !== "null") {
        const { isOptional, isNullable, examples, ...coreType } = t;
        unionTypes.push(coreType);
      }
    });
    const uniqueTypeStrings = new Set(unionTypes.map((t) => JSON.stringify(t)));
    const uniqueTypes = Array.from(uniqueTypeStrings).map((s) => JSON.parse(s));
    mergedCoreType =
      uniqueTypes.length === 1
        ? uniqueTypes[0]
        : { type: "union", of: uniqueTypes };
  }

  if (mergedCoreType.type !== "object" && mergedCoreType.type !== "array") {
    const combinedExamples = [
      ...(type1.examples || []),
      ...(type2.examples || []),
    ];
    const uniqueExamples = [...new Set(combinedExamples)].filter(
      (e) => e !== null
    );

    const hasMeaningfulExamples = !(
      uniqueExamples.length === 1 && uniqueExamples[0] === ""
    );

    if (uniqueExamples.length > 0 && hasMeaningfulExamples) {
      const totalLength = JSON.stringify(uniqueExamples).length;
      const finalExamples =
        totalLength > 100 && uniqueExamples.length > 1
          ? uniqueExamples.slice(0, 1)
          : uniqueExamples;

      mergedCoreType.examples = finalExamples;
    }
  }

  if (type1.isOptional || type2.isOptional) {
    mergedCoreType.isOptional = true;
  }
  if (
    type1.type === "null" ||
    type2.type === "null" ||
    type1.isNullable ||
    type2.isNullable
  ) {
    if (mergedCoreType.type !== "null") {
      mergedCoreType.isNullable = true;
    }
  }

  return mergedCoreType;
}

/**
 * Generates a Zod schema string from our standardized type descriptor,
 * including the .openapi() examples extension.
 */
function generateZodSchema(type) {
  let schemaString;

  switch (type.type) {
    case "string":
      schemaString = "z.string()";
      break;
    case "number":
      schemaString = "z.number()";
      break;
    case "boolean":
      schemaString = "z.boolean()";
      break;
    case "null":
      schemaString = "z.null()";
      break;
    case "array":
      schemaString = `z.array(${generateZodSchema(type.of)})`;
      break;
    case "object":
      const shape = Object.entries(type.shape)

        .map(([key, value]) => `  "${key}": ${generateZodSchema(value)}`)
        .join(",\n");
      schemaString = `z.object({\n${shape}\n})`;
      break;
    case "union":
      const unionSchemas = type.of.map(generateZodSchema).join(", ");
      schemaString = `z.union([${unionSchemas}])`;
      break;
    default:
      schemaString = "z.any()";
  }

  if (
    type.examples &&
    type.examples.length > 0 &&
    (type.examples.length === 1 ? type.examples[0] !== "" : true)
  ) {
    const examplesString = JSON.stringify(type.examples);
    schemaString += `.openapi({ examples: ${examplesString} })`;
  }

  if (type.isNullable) {
    schemaString += ".nullable()";
  }
  if (type.isOptional) {
    schemaString += ".optional()";
  }

  return schemaString;
}

function main(pattern) {
  console.log("Starting schema generation...");
  console.log(`Looking for files matching pattern: ${pattern}`);
  console.log(`Current working directory: ${process.cwd()}`);

  const files = glob.sync(pattern, {
    absolute: true,
    nodir: true,
    nocase: true,
  });
  console.log(
    `Matched files: ${files.length > 0 ? files.join(", ") : "No files found"}`
  );

  if (files.length === 0) {
    console.error(
      "No files matched the pattern. Tip: Did you enclose the pattern in quotes?"
    );
    process.exit(1);
  }

  console.log(`Found ${files.length} JSON file(s) to process.`);

  let commonSchema = null;

  files.forEach((file) => {
    try {
      console.log(`Processing file: ${file}`);
      const content = fs.readFileSync(file, "utf-8");
      const json = JSON.parse(content);

      const fileSchema = inferType(json);

      if (commonSchema === null) {
        commonSchema = fileSchema;
      } else {
        commonSchema = mergeSchemas(commonSchema, fileSchema);
      }
    } catch (error) {
      console.error(
        `Error processing file ${file}: ${error.message}. Skipping.`
      );
    }
  });

  if (commonSchema === null) {
    console.error(
      "Could not generate a schema. No valid JSON files were processed."
    );
    process.exit(1);
  }

  const zodSchemaCode = `const { z } = require("zod");\n\nconst schema = ${generateZodSchema(
    commonSchema
  )};\n\nmodule.exports = schema;\n`;

  const outputPath = path.join(process.cwd(), "schema.js");
  fs.writeFileSync(outputPath, zodSchemaCode, "utf-8");

  console.log("\nSchema generation complete!");
  console.log(`  Total JSON files processed: ${files.length}`);
  console.log(`  Zod schema written to: ${outputPath}`);
}

const pattern = process.argv[2];
if (!pattern) {
  console.error("Usage: node myscript.js <file-pattern>");
  console.error('Example: node myscript.js "data/**/*.json"');
  process.exit(1);
}

main(pattern);
