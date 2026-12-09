// Edits for the backend files that mention what the blueprint does not have: the document worker (Tika, Pub/Sub, the
// buckets), uploads and documents. See sync-transforms.mjs.
import { cut, dropTest, swap } from './sync-transforms.mjs';

const WORKER_ENV = /  \/\/ Document worker settings\.\n[\s\S]*?  PUBSUB_PUSH_SA_EMAIL: z\.email\(\),\n/;

export const BACKEND_TRANSFORMS = {
  'backend/src/app.module.ts': (t) => {
    for (const name of ['Documents', 'Uploads']) {
      t = cut(t, new RegExp(`import \\{ ${name}Module \\} from [^\\n]*\\n`), `${name}Module import`);
      t = cut(t, `    ${name}Module,\n`, `${name}Module entry`);
    }
    return t;
  },

  'backend/src/config/env.validation.ts': (t) => {
    t = cut(t, '  GCS_BUCKET: z.string().min(1),\n', 'GCS_BUCKET');
    return cut(t, WORKER_ENV, 'worker settings');
  },

  'backend/src/config/env.validation.spec.ts': (t) => {
    t = cut(t, /const worker = \{[\s\S]*?\};\n\n/, 'worker object');
    t = cut(t, "  GCS_BUCKET: 'dms-documents',\n", 'GCS_BUCKET');
    t = cut(t, '  ...worker,\n', 'worker spread');
    t = cut(t, "    'GCS_BUCKET',\n", 'GCS_BUCKET missing test');
    t = cut(t, '    ...Object.keys(worker),\n', 'worker missing test');
    return dropTest(t, 'rejects a TIKA_URL');
  },

  'backend/.env.example': (t) => {
    t = cut(t, 'GCS_BUCKET=\n', 'GCS_BUCKET');
    return cut(t, /# Document worker[\s\S]*?PUBSUB_PUSH_SA_EMAIL=\n/, 'worker settings');
  },

  'backend/vitest.config.e2e.ts': (t) => {
    t = cut(t, /      GCS_BUCKET[^\n]*\n/, 'GCS_BUCKET');
    return cut(t, /      TIKA_URL[\s\S]*?PUBSUB_PUSH_SA_EMAIL[^\n]*\n/, 'worker env');
  },
};
