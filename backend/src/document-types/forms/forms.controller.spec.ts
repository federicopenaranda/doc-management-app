import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../auth/auth.model.js';
import { FormsController } from './forms.controller.js';
import type { FormsService } from './forms.service.js';

const request = { user: { id: 'u1' } } as AuthenticatedRequest;
const ID = '6f1e0f0e-5d3c-4b7a-9d52-0a1f3c2b7e11';

function setup() {
  const service = {
    get: vi.fn().mockResolvedValue({}),
    saveDraft: vi.fn().mockResolvedValue({}),
    publish: vi.fn().mockResolvedValue({}),
    versions: vi.fn().mockResolvedValue([]),
  };
  return {
    service,
    controller: new FormsController(service as unknown as FormsService),
  };
}

describe('FormsController', () => {
  it('passes the user, the type and the body to the service', async () => {
    const { controller, service } = setup();

    await controller.get(request, ID);
    expect(service.get).toHaveBeenCalledWith('u1', ID);
    await controller.saveDraft(request, ID, {
      definition: { a: 1 },
      baseUpdatedAt: '2026-11-30T12:00:00.123Z',
    });
    expect(service.saveDraft).toHaveBeenCalledWith(
      'u1',
      ID,
      { a: 1 },
      '2026-11-30T12:00:00.123Z',
    );
    await controller.publish(request, ID);
    expect(service.publish).toHaveBeenCalledWith('u1', ID);
    await controller.versions(request, ID);
    expect(service.versions).toHaveBeenCalledWith('u1', ID);
  });

  it('answers 404 for a type id that is not a uuid', () => {
    const { controller } = setup();

    expect(() => controller.get(request, 'nope')).toThrow(NotFoundException);
  });

  it('answers 400 for a body without a definition, with an extra field, or with a bad base time', () => {
    const { controller } = setup();

    for (const body of [
      { baseUpdatedAt: null },
      { definition: {}, baseUpdatedAt: null, extra: 1 },
      { definition: {}, baseUpdatedAt: 'yesterday' },
    ]) {
      expect(() => controller.saveDraft(request, ID, body)).toThrow(
        BadRequestException,
      );
    }
  });
});
