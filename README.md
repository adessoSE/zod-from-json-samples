# @adesso-se/zod-from-json-samples

This utility generates a single, robust Zod schema from one or more JSON files. It intelligently infers types by merging the structures of multiple JSON samples, with built-in support for optional fields, union types, and adding examples for OpenAPI documentation.

## Usage

Run the script using `npx` and provide a glob pattern to select your JSON sample files. Remember to enclose the pattern in quotes.

```bash
npx @adesso-se/zod-from-json-samples "path/to/your/json_samples/**/*.json"
```

The script will process all matching files and generate a `schema.js` file in your current working directory, containing the final Zod schema.

### Example

Given two JSON files:

`user1.json`:

```json
{
  "id": 1,
  "name": "John Doe",
  "email": "john.doe@example.com"
}
```

`user2.json`:

```json
{
  "id": 2,
  "name": "Jane Doe",
  "email": null,
  "age": 30
}
```

Running the command:

```bash
npx @adesso-se/zod-from-json-samples "user*.json"
```

Will produce `schema.js` with the following content:

```javascript
export const MySchema = z.object({
  id: z.number().openapi({ examples: [1, 2] }),
  name: z.string().openapi({ examples: ["John Doe", "Jane Doe"] }),
  email: z
    .string()
    .openapi({ examples: ["john.doe@example.com"] })
    .nullable(),
  age: z
    .number()
    .openapi({ examples: [30] })
    .optional(),
});
```

## Features

- **Type Inference**: Analyzes JSON files to infer data types (string, number, boolean, array, object, null).
- **Schema Merging**: Combines multiple JSON structures into a single, comprehensive schema.
- **Optional Fields**: Automatically marks fields as optional if they don't appear in every JSON sample.
- **Union Types**: Creates union types when a field has different data types across samples.
- **OpenAPI Examples**: Includes values from your JSON files as examples in the generated schema using `.openapi({ examples: [...] })`.
