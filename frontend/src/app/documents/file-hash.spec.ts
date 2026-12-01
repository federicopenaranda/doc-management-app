import { sha256Hex } from './file-hash';

describe('sha256Hex', () => {
  it('gives the lowercase hex SHA-256 of a file', async () => {
    expect(await sha256Hex(new Blob(['abc']))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
