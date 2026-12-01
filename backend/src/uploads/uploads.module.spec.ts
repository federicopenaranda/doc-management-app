import { UploadsModule } from './uploads.module.js';

describe('UploadsModule', () => {
  it('serves no routes any more (files go up with POST /documents), it only provides the signer and the clock', () => {
    expect(Reflect.getMetadata('controllers', UploadsModule) ?? []).toEqual([]);
  });
});
