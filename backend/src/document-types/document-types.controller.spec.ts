import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.model.js';
import { DocumentTypesController } from './document-types.controller.js';
import type { DocumentTypesService } from './document-types.service.js';

const request = { user: { id: 'u1' } } as AuthenticatedRequest;
const ID = '6f1e0f0e-5d3c-4b7a-9d52-0a1f3c2b7e11';

function setup() {
  const service = {
    list: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue({ id: ID }),
    update: vi.fn().mockResolvedValue({ id: ID }),
    setEnabled: vi.fn().mockResolvedValue({ id: ID }),
    archive: vi.fn().mockResolvedValue(undefined),
  };
  return {
    service,
    controller: new DocumentTypesController(
      service as unknown as DocumentTypesService,
    ),
  };
}

describe('DocumentTypesController', () => {
  it('passes the logged-in user and a trimmed body to the service', async () => {
    const { controller, service } = setup();

    await controller.list(request);
    expect(service.list).toHaveBeenCalledWith('u1');

    await controller.create(request, {
      name: '  Invoice ',
      documentType: 'record_set',
    });
    expect(service.create).toHaveBeenCalledWith('u1', {
      name: 'Invoice',
      documentType: 'record_set',
    });

    await controller.update(request, ID, {
      name: 'Bill',
      documentType: 'record',
    });
    expect(service.update).toHaveBeenCalledWith('u1', ID, {
      name: 'Bill',
      documentType: 'record',
    });

    await controller.enable(request, ID);
    expect(service.setEnabled).toHaveBeenCalledWith('u1', ID, true);
    await controller.disable(request, ID);
    expect(service.setEnabled).toHaveBeenCalledWith('u1', ID, false);
    await controller.archive(request, ID);
    expect(service.archive).toHaveBeenCalledWith('u1', ID);
  });

  it('answers 400 for an unknown kind, an empty name or an extra field', async () => {
    const { controller, service } = setup();

    for (const body of [
      { name: 'Invoice', documentType: 'folder' },
      { name: '   ', documentType: 'record' },
      { name: 'Invoice', documentType: 'record', clientId: 'x' },
    ]) {
      expect(() => controller.create(request, body)).toThrow(
        BadRequestException,
      );
    }
    expect(service.create).not.toHaveBeenCalled();
  });

  it('answers 404 for an id that is not a uuid', async () => {
    const { controller, service } = setup();

    expect(() =>
      controller.update(request, 'nope', { name: 'A', documentType: 'record' }),
    ).toThrow(NotFoundException);
    expect(() => controller.archive(request, 'nope')).toThrow(
      NotFoundException,
    );
    expect(service.update).not.toHaveBeenCalled();
  });
});
