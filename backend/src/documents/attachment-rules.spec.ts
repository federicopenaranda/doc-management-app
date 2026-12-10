import { acceptsContentType, attachmentKey } from './attachment-rules.js';

const DOCX =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

describe('acceptsContentType', () => {
  it.each([
    [['any'], 'application/zip', true],
    [['pdf'], 'application/pdf', true],
    [['pdf'], 'image/png', false],
    [['image'], 'image/png', true],
    [['image'], 'image/jpeg', true],
    [['image'], 'application/pdf', false],
    [['word'], 'application/msword', true],
    [['word'], DOCX, true],
    [['word'], XLSX, false],
    [['excel'], 'application/vnd.ms-excel', true],
    [['excel'], XLSX, true],
    [['excel'], DOCX, false],
    [['pdf', 'image'], 'image/gif', true],
    [['pdf', 'image'], 'application/msword', false],
    [['pdf'], 'application/octet-stream', false],
  ] as const)('%j accepts %s: %s', (kinds, type, expected) => {
    expect(acceptsContentType(kinds, type)).toBe(expected);
  });
});

describe('attachmentKey', () => {
  it('puts the file under attachments, the client, the document, the field and its own id', () => {
    expect(
      attachmentKey(
        'acme-20261103-3f9a1c2b',
        'd1',
        'contract',
        'a1',
        'Sign ed.pdf',
      ),
    ).toBe('attachments/acme-20261103-3f9a1c2b/d1/contract/a1/Sign ed.pdf');
  });
});
