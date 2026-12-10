import { z } from 'zod';

// The name becomes the object name in the bucket: no folders, no control characters.
export const fileName = z
  .string()
  .min(1)
  .max(255)
  // oxlint-disable-next-line no-control-regex -- matching control characters is the point
  .refine((name) => !/[/\\\u0000-\u001f\u007f]/.test(name), {
    message: 'must not contain slashes or control characters',
  })
  .refine((name) => name !== '.' && name !== '..', {
    message: 'must not be "." or ".."',
  });

/** `POST /documents`: the values are checked against the form version by the service. */
export const entrySchema = z.strictObject({
  typeId: z.uuid(),
  formId: z.uuid(),
  values: z.record(z.string(), z.unknown()),
  file: z
    .strictObject({
      name: fileName,
      contentType: z.string().min(1).max(255),
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
    })
    .nullable(),
});

export type EntryBody = z.infer<typeof entrySchema>;

/** `PUT /documents/:id`: only the values; the original file is never changed by an edit. */
export const updateSchema = z.strictObject({
  values: z.record(z.string(), z.unknown()),
});

export type UpdateBody = z.infer<typeof updateSchema>;
