import { bootstrapStatements, quoteIdent } from './db-bootstrap.mjs';

describe('quoteIdent', () => {
  it('double-quotes an identifier and doubles embedded quotes', () => {
    expect(quoteIdent('backend-run@p.iam')).toBe('"backend-run@p.iam"');
    expect(quoteIdent('a"b')).toBe('"a""b"');
  });
});

describe('bootstrapStatements', () => {
  const iamUser = 'backend-run@doc-management-sandbox.iam';
  const sql = bootstrapStatements(iamUser);
  const users = sql.find((s) => s.includes('CREATE TABLE IF NOT EXISTS users'));

  it('creates the vector extension only when missing (safe to run twice)', () => {
    expect(sql).toContain('CREATE EXTENSION IF NOT EXISTS vector');
  });

  it('no longer creates, grants or fills the old prueba test table', () => {
    expect(sql.filter((s) => s.includes('prueba'))).toEqual([]);
  });

  it('creates the users table: uuid id, required email and password hash, active flag, creation time', () => {
    expect(users).toMatch(/id uuid PRIMARY KEY DEFAULT gen_random_uuid\(\)/);
    expect(users).toMatch(/email text NOT NULL/);
    expect(users).toMatch(/password_hash text NOT NULL/);
    expect(users).toMatch(/is_active boolean NOT NULL DEFAULT true/);
    expect(users).toMatch(/created_at timestamptz NOT NULL DEFAULT now\(\)/);
  });

  it('makes the email unique whatever its letter case', () => {
    expect(sql).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_key ON users (lower(email))',
    );
  });

  it('adds first and last name to users, safe to repeat and keeping the rows that exist', () => {
    const add = sql.filter(
      (s) =>
        s.startsWith('ALTER TABLE users') && /first_name|last_name/.test(s),
    );

    expect(add).toEqual([
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS first_name text NOT NULL DEFAULT ''",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS last_name text NOT NULL DEFAULT ''",
    ]);
    expect(sql.indexOf(add[0])).toBeGreaterThan(sql.indexOf(users));
  });

  it('adds archived_at and archived_by to users: when a user was archived and by whom, so the history is kept', () => {
    expect(sql).toContain(
      'ALTER TABLE users ADD COLUMN IF NOT EXISTS archived_at timestamptz',
    );
    expect(sql).toContain(
      'ALTER TABLE users ADD COLUMN IF NOT EXISTS archived_by uuid REFERENCES users(id)',
    );
  });

  it('adds a language to users (SCRUM-19): English or Spanish, English for everyone who exists', () => {
    const add = sql.find((s) =>
      s.includes('ADD COLUMN IF NOT EXISTS language'),
    );

    expect(add).toBe(
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'es'))",
    );
    expect(sql.indexOf(add)).toBeGreaterThan(
      sql.findIndex((s) => s.startsWith('CREATE TABLE IF NOT EXISTS users')),
    );
  });

  it('makes Spanish the default language of new users (SCRUM-32) and leaves existing rows alone', () => {
    const setDefault = sql.find((s) =>
      s.includes('ALTER COLUMN language SET DEFAULT'),
    );

    expect(setDefault).toBe(
      "ALTER TABLE users ALTER COLUMN language SET DEFAULT 'es'",
    );
    expect(sql.indexOf(setDefault)).toBeGreaterThan(
      sql.findIndex((s) => s.includes('ADD COLUMN IF NOT EXISTS language')),
    );
    expect(sql.filter((s) => /^UPDATE users/i.test(s))).toEqual([]);
  });

  it('never gives the backend identity the right to delete rows (users are archived, not deleted)', () => {
    expect(sql.filter((s) => /DELETE/i.test(s))).toEqual([]);
  });

  it('lets the backend identity read, add and update users, never delete them', () => {
    const grant = sql.find(
      (s) => s.startsWith('GRANT') && s.includes('ON users'),
    );

    expect(grant).toBe(`GRANT SELECT, INSERT, UPDATE ON users TO "${iamUser}"`);
  });

  describe('refresh_tokens', () => {
    const refresh = sql.find((s) =>
      s.includes('CREATE TABLE IF NOT EXISTS refresh_tokens'),
    );

    it('stores only a unique hash of each token, its owner, its expiry and when it was used', () => {
      expect(refresh).toMatch(
        /id uuid PRIMARY KEY DEFAULT gen_random_uuid\(\)/,
      );
      expect(refresh).toMatch(/user_id uuid NOT NULL REFERENCES users\(id\)/);
      expect(refresh).toMatch(/token_hash text NOT NULL UNIQUE/);
      expect(refresh).toMatch(/expires_at timestamptz NOT NULL/);
      expect(refresh).toMatch(/used_at timestamptz(?! NOT NULL)/);
      expect(refresh).not.toMatch(/token text/);
    });

    it('lets the backend identity read, add and update tokens, never delete them', () => {
      const grant = sql.find(
        (s) => s.startsWith('GRANT') && s.includes('ON refresh_tokens'),
      );

      expect(grant).toBe(
        `GRANT SELECT, INSERT, UPDATE ON refresh_tokens TO "${iamUser}"`,
      );
    });

    it('is created after users, which it points to', () => {
      expect(sql.indexOf(refresh)).toBeGreaterThan(sql.indexOf(users));
    });
  });

  describe('clients', () => {
    const clients = sql.find((s) =>
      s.includes('CREATE TABLE IF NOT EXISTS clients'),
    );

    it('has a uuid id, a required name, prefix and email, optional address, code and phone, and creation, update and disable times', () => {
      expect(clients).toMatch(
        /id uuid PRIMARY KEY DEFAULT gen_random_uuid\(\)/,
      );
      for (const column of ['name', 'prefix', 'email']) {
        expect(clients).toMatch(new RegExp(`${column} text NOT NULL`));
      }
      expect(clients).toMatch(/CHECK \(char_length\(prefix\) <= 10\)/);
      for (const column of ['address', 'code', 'phone']) {
        expect(clients).toMatch(new RegExp(`${column} text(?! NOT NULL)`));
      }
      expect(clients).toMatch(
        /created_at timestamptz NOT NULL DEFAULT now\(\)/,
      );
      expect(clients).toMatch(
        /updated_at timestamptz NOT NULL DEFAULT now\(\)/,
      );
      expect(clients).toMatch(/disabled_at timestamptz(?! NOT NULL)/);
    });

    it('keeps a code unique ignoring letter case, only when there is one', () => {
      expect(sql).toContain(
        'CREATE UNIQUE INDEX IF NOT EXISTS clients_code_lower_key ON clients (lower(code)) WHERE code IS NOT NULL',
      );
    });

    it('keeps the email and the prefix unique ignoring letter case', () => {
      expect(sql).toContain(
        'CREATE UNIQUE INDEX IF NOT EXISTS clients_email_lower_key ON clients (lower(email))',
      );
      expect(sql).toContain(
        'CREATE UNIQUE INDEX IF NOT EXISTS clients_prefix_lower_key ON clients (lower(prefix))',
      );
    });

    it('lets the backend identity read, add and update clients, never delete them', () => {
      expect(sql).toContain(
        `GRANT SELECT, INSERT, UPDATE ON clients TO "${iamUser}"`,
      );
    });

    it('gives a client a unique storage folder: added, filled for old clients, then required and unique', () => {
      const at = (text) => sql.findIndex((s) => s.includes(text));
      const add =
        'ALTER TABLE clients ADD COLUMN IF NOT EXISTS storage_folder text';
      const backfill = sql.find(
        (s) =>
          s.startsWith('UPDATE clients SET storage_folder') &&
          s.includes('WHERE storage_folder IS NULL'),
      );
      const required =
        'ALTER TABLE clients ALTER COLUMN storage_folder SET NOT NULL';
      const unique =
        'CREATE UNIQUE INDEX IF NOT EXISTS clients_storage_folder_key ON clients (storage_folder)';

      expect(sql).toContain(add);
      expect(backfill).toBeDefined();
      expect(sql).toContain(required);
      expect(sql).toContain(unique);
      expect(at(add)).toBeGreaterThan(at('CREATE TABLE IF NOT EXISTS clients'));
      expect(at(backfill)).toBeGreaterThan(at(add));
      expect(at(required)).toBeGreaterThan(at(backfill));
      expect(at(unique)).toBeGreaterThan(at(required));
    });
  });

  describe('documents', () => {
    const documents = sql.find((s) =>
      s.includes('CREATE TABLE IF NOT EXISTS documents'),
    );
    const at = (text) => sql.findIndex((s) => s.includes(text));

    it('has a uuid id and a required client, storage path, original name, size, uploader, creation and update time', () => {
      expect(documents).toMatch(
        /id uuid PRIMARY KEY DEFAULT gen_random_uuid\(\)/,
      );
      expect(documents).toMatch(
        /client_id uuid NOT NULL REFERENCES clients\(id\)/,
      );
      expect(documents).toMatch(/storage_path text NOT NULL/);
      expect(documents).toMatch(/original_name text NOT NULL/);
      expect(documents).toMatch(/size_bytes bigint NOT NULL/);
      expect(documents).toMatch(
        /uploaded_by uuid NOT NULL REFERENCES users\(id\)/,
      );
      expect(documents).toMatch(
        /created_at timestamptz NOT NULL DEFAULT now\(\)/,
      );
      expect(documents).toMatch(
        /updated_at timestamptz NOT NULL DEFAULT now\(\)/,
      );
    });

    it('adds the type, form version, values, sha256 and authors, after the form table exists', () => {
      const added = [
        'ADD COLUMN IF NOT EXISTS client_doc_type_id uuid REFERENCES client_doc_type(id)',
        'ADD COLUMN IF NOT EXISTS client_doc_type_form_id uuid REFERENCES client_doc_type_form(id)',
        `ADD COLUMN IF NOT EXISTS "values" jsonb NOT NULL DEFAULT '{}'`,
        'ADD COLUMN IF NOT EXISTS sha256 text',
        'ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES users(id)',
        'ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES users(id)',
      ];
      const formTable = at('CREATE TABLE IF NOT EXISTS client_doc_type_form');
      for (const column of added) {
        expect(sql).toContain(`ALTER TABLE documents ${column}`);
        expect(at(`ALTER TABLE documents ${column}`)).toBeGreaterThan(
          formTable,
        );
      }
    });

    it('makes the file columns optional (a document may have no digital document)', () => {
      for (const column of [
        'storage_path',
        'original_name',
        'size_bytes',
        'uploaded_by',
      ]) {
        expect(sql).toContain(
          `ALTER TABLE documents ALTER COLUMN ${column} DROP NOT NULL`,
        );
      }
    });

    it('allows one file per sha256 within a client', () => {
      const unique =
        'CREATE UNIQUE INDEX IF NOT EXISTS documents_client_sha256_key ON documents (client_id, sha256) WHERE sha256 IS NOT NULL';
      expect(sql).toContain(unique);
      expect(at(unique)).toBeGreaterThan(
        at('ALTER TABLE documents ADD COLUMN IF NOT EXISTS sha256 text'),
      );
    });

    it('allows one row per storage path (a redelivered message updates it) and indexes the list by client', () => {
      expect(sql).toContain(
        'CREATE UNIQUE INDEX IF NOT EXISTS documents_storage_path_key ON documents (storage_path)',
      );
      expect(sql).toContain(
        'CREATE INDEX IF NOT EXISTS documents_client_id_idx ON documents (client_id, created_at DESC)',
      );
    });

    it('is created after clients and users, and the backend identity may read, add and update it, never delete', () => {
      expect(at('CREATE TABLE IF NOT EXISTS documents')).toBeGreaterThan(
        at('CREATE TABLE IF NOT EXISTS clients'),
      );
      expect(at('CREATE TABLE IF NOT EXISTS documents')).toBeGreaterThan(
        at('CREATE TABLE IF NOT EXISTS users'),
      );
      expect(sql).toContain(
        `GRANT SELECT, INSERT, UPDATE ON documents TO "${iamUser}"`,
      );
    });
  });

  describe('custom lists', () => {
    const list = sql.find((s) =>
      s.includes('CREATE TABLE IF NOT EXISTS client_custom_list ('),
    );
    const item = sql.find((s) =>
      s.includes('CREATE TABLE IF NOT EXISTS client_custom_list_item'),
    );
    const index = (name) => sql.find((s) => s.includes(name));

    it('creates the list table, owned by a client', () => {
      expect(list).toMatch(/client_id uuid NOT NULL REFERENCES clients\(id\)/);
      expect(list).toMatch(/name text NOT NULL/);
      expect(list).toMatch(/archived_at timestamptz/);
    });

    it('creates the item table with a required name and an optional code', () => {
      expect(item).toMatch(
        /list_id uuid NOT NULL REFERENCES client_custom_list\(id\)/,
      );
      expect(item).toMatch(/name text NOT NULL/);
      expect(item).toMatch(/code text,/);
      expect(item).toMatch(/archived_at timestamptz/);
    });

    it('keeps names and codes unique only among items that are not archived', () => {
      expect(index('client_custom_list_name_key')).toMatch(
        /UNIQUE INDEX IF NOT EXISTS client_custom_list_name_key ON client_custom_list \(client_id, lower\(name\)\) WHERE archived_at IS NULL/,
      );
      expect(index('client_custom_list_item_name_key')).toMatch(
        /ON client_custom_list_item \(list_id, lower\(name\)\) WHERE archived_at IS NULL/,
      );
      expect(index('client_custom_list_item_code_key')).toMatch(
        /ON client_custom_list_item \(list_id, lower\(code\)\) WHERE archived_at IS NULL AND code IS NOT NULL/,
      );
    });

    it('lets the backend identity read, add and change both tables, never delete', () => {
      expect(sql).toContain(
        `GRANT SELECT, INSERT, UPDATE ON client_custom_list TO "${iamUser}"`,
      );
      expect(sql).toContain(
        `GRANT SELECT, INSERT, UPDATE ON client_custom_list_item TO "${iamUser}"`,
      );
      expect(
        sql.some((s) => /DELETE/.test(s) && s.includes('client_custom_list')),
      ).toBe(false);
    });
  });

  describe('document attachments', () => {
    const table = sql.find((s) =>
      s.includes('CREATE TABLE IF NOT EXISTS document_attachment'),
    );
    const index = (name) => sql.find((s) => s.includes(name));

    it('creates the table, owned by a document, with who added and removed and when', () => {
      expect(table).toMatch(
        /document_id uuid NOT NULL REFERENCES documents\(id\)/,
      );
      expect(table).toMatch(/field_key text NOT NULL/);
      expect(table).toMatch(/file_name text NOT NULL/);
      expect(table).toMatch(/content_type text NOT NULL/);
      expect(table).toMatch(/size_bytes bigint NOT NULL/);
      expect(table).toMatch(/storage_path text NOT NULL/);
      expect(table).toMatch(/created_by uuid REFERENCES users\(id\)/);
      expect(table).toMatch(/confirmed_at timestamptz/);
      expect(table).toMatch(/removed_at timestamptz/);
      expect(table).toMatch(/removed_by uuid REFERENCES users\(id\)/);
    });

    it('keeps each object path once and indexes the active files of a field', () => {
      expect(index('document_attachment_storage_path_key')).toMatch(
        /UNIQUE INDEX IF NOT EXISTS document_attachment_storage_path_key ON document_attachment \(storage_path\)/,
      );
      expect(index('document_attachment_document_idx')).toMatch(
        /ON document_attachment \(document_id, field_key\) WHERE removed_at IS NULL/,
      );
    });

    it('lets the backend identity read, add and change it, never delete', () => {
      expect(sql).toContain(
        `GRANT SELECT, INSERT, UPDATE ON document_attachment TO "${iamUser}"`,
      );
      expect(
        sql.some((s) => /DELETE/.test(s) && s.includes('document_attachment')),
      ).toBe(false);
    });
  });

  describe('roles', () => {
    const roles = sql.find((s) =>
      s.includes('CREATE TABLE IF NOT EXISTS roles'),
    );
    const userRoles = sql.find((s) =>
      s.includes('CREATE TABLE IF NOT EXISTS user_roles'),
    );
    const at = (text) => sql.findIndex((s) => s.includes(text));

    it('has the role key as its primary key and a required name', () => {
      expect(roles).toMatch(/key text PRIMARY KEY/);
      expect(roles).toMatch(/name text NOT NULL/);
    });

    it('seeds the four roles, and can run twice', () => {
      const seed = sql.find((s) => s.startsWith('INSERT INTO roles'));

      for (const key of ['viewer', 'editor', 'admin', 'site_admin']) {
        expect(seed).toContain(`'${key}'`);
      }
      expect(seed).toMatch(/ON CONFLICT \(key\) DO NOTHING/);
    });

    it('assigns a role to a user with who granted it and when, and keeps a revoked row (history)', () => {
      expect(userRoles).toMatch(/user_id uuid NOT NULL REFERENCES users\(id\)/);
      expect(userRoles).toMatch(
        /role_key text NOT NULL REFERENCES roles\(key\)/,
      );
      expect(userRoles).toMatch(
        /granted_at timestamptz NOT NULL DEFAULT now\(\)/,
      );
      expect(userRoles).toMatch(/granted_by uuid REFERENCES users\(id\)/);
      expect(userRoles).toMatch(/revoked_at timestamptz(?! NOT NULL)/);
      expect(userRoles).toMatch(/revoked_by uuid REFERENCES users\(id\)/);
    });

    it('allows one active row per user and role, but many revoked ones', () => {
      expect(sql).toContain(
        'CREATE UNIQUE INDEX IF NOT EXISTS user_roles_active_key ON user_roles (user_id, role_key) WHERE revoked_at IS NULL',
      );
    });

    it('gives a user an optional client, after the clients table exists', () => {
      const alter =
        'ALTER TABLE users ADD COLUMN IF NOT EXISTS client_id uuid REFERENCES clients(id)';

      expect(sql).toContain(alter);
      expect(at(alter)).toBeGreaterThan(
        at('CREATE TABLE IF NOT EXISTS clients'),
      );
    });

    it('gives every user that has no active role the site_admin role, so nobody is left without one', () => {
      const backfill = sql.find((s) => s.startsWith('INSERT INTO user_roles'));

      expect(backfill).toMatch(/'site_admin'/);
      expect(backfill).toMatch(/NOT EXISTS/);
      expect(backfill).toMatch(/revoked_at IS NULL/);
      expect(at(backfill)).toBeGreaterThan(at('INSERT INTO roles'));
    });

    it('is created after users and roles, which it points to', () => {
      expect(sql.indexOf(userRoles)).toBeGreaterThan(sql.indexOf(roles));
      expect(sql.indexOf(roles)).toBeGreaterThan(sql.indexOf(users));
    });

    it('lets the backend identity read the roles, and read, add and update the assignments', () => {
      expect(sql).toContain(`GRANT SELECT ON roles TO "${iamUser}"`);
      expect(sql).toContain(
        `GRANT SELECT, INSERT, UPDATE ON user_roles TO "${iamUser}"`,
      );
    });
  });

  describe('client_doc_type', () => {
    const docTypes = sql.find((s) =>
      s.includes('CREATE TABLE IF NOT EXISTS client_doc_type'),
    );

    it('creates the table with its client, name, kind, enabled flag, times and archive columns', () => {
      expect(docTypes).toMatch(
        /id uuid PRIMARY KEY DEFAULT gen_random_uuid\(\)/,
      );
      expect(docTypes).toMatch(
        /client_id uuid NOT NULL REFERENCES clients\(id\)/,
      );
      expect(docTypes).toMatch(/name text NOT NULL/);
      expect(docTypes).toMatch(
        /document_type text NOT NULL CHECK \(document_type IN \('record_set', 'record'\)\)/,
      );
      expect(docTypes).toMatch(/enabled boolean NOT NULL DEFAULT true/);
      expect(docTypes).toMatch(
        /updated_at timestamptz NOT NULL DEFAULT now\(\)/,
      );
      expect(docTypes).toMatch(/archived_by uuid REFERENCES users\(id\)/);
    });

    it('records who created and who last changed each type, safe to repeat on the existing table', () => {
      expect(sql).toContain(
        'ALTER TABLE client_doc_type ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES users(id)',
      );
      expect(sql).toContain(
        'ALTER TABLE client_doc_type ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES users(id)',
      );
      expect(
        sql.findIndex((s) => s.includes('ADD COLUMN IF NOT EXISTS created_by')),
      ).toBeGreaterThan(sql.indexOf(docTypes));
    });

    it('keeps names unique per client whatever the case, among the types not archived', () => {
      expect(sql).toContain(
        'CREATE UNIQUE INDEX IF NOT EXISTS client_doc_type_name_key ON client_doc_type (client_id, lower(name)) WHERE archived_at IS NULL',
      );
    });

    it('lets the backend identity read, add and update them, never delete', () => {
      expect(sql).toContain(
        `GRANT SELECT, INSERT, UPDATE ON client_doc_type TO "${iamUser}"`,
      );
      expect(
        sql.some((s) => /DELETE/.test(s) && s.includes('client_doc_type')),
      ).toBe(false);
    });
  });

  describe('client_doc_type_form', () => {
    const forms = sql.find((s) =>
      s.includes('CREATE TABLE IF NOT EXISTS client_doc_type_form'),
    );

    it('creates one row per version of a type, the definition as jsonb, draft rows without a version', () => {
      expect(forms).toMatch(/id uuid PRIMARY KEY DEFAULT gen_random_uuid\(\)/);
      expect(forms).toMatch(
        /client_doc_type_id uuid NOT NULL REFERENCES client_doc_type\(id\)/,
      );
      expect(forms).toMatch(/version int,/);
      expect(forms).toMatch(
        /status text NOT NULL CHECK \(status IN \('draft', 'published'\)\)/,
      );
      expect(forms).toMatch(/definition jsonb NOT NULL/);
      expect(forms).toMatch(/published_by uuid REFERENCES users\(id\)/);
      expect(forms).toMatch(/published_at timestamptz/);
      expect(forms).toMatch(
        /CHECK \(\(status = 'draft'\) = \(version IS NULL\)\)/,
      );
    });

    it('allows one draft per type and one row per version number', () => {
      expect(sql).toContain(
        "CREATE UNIQUE INDEX IF NOT EXISTS client_doc_type_form_draft_key ON client_doc_type_form (client_doc_type_id) WHERE status = 'draft'",
      );
      expect(sql).toContain(
        'CREATE UNIQUE INDEX IF NOT EXISTS client_doc_type_form_version_key ON client_doc_type_form (client_doc_type_id, version) WHERE version IS NOT NULL',
      );
    });

    it('comes after client_doc_type, and the backend may read, add and update but never delete', () => {
      const types = sql.findIndex((s) =>
        s.includes('CREATE TABLE IF NOT EXISTS client_doc_type ('),
      );
      expect(sql.indexOf(forms)).toBeGreaterThan(types);
      expect(sql).toContain(
        `GRANT SELECT, INSERT, UPDATE ON client_doc_type_form TO "${iamUser}"`,
      );
      expect(
        sql.some((s) => /DELETE/.test(s) && s.includes('client_doc_type_form')),
      ).toBe(false);
    });
  });

  it('refuses a user name with a quote or a semicolon', () => {
    expect(() => bootstrapStatements('x";DROP TABLE users;--')).toThrow(
      'DB user',
    );
  });
});
