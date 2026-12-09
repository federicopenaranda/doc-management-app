import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.model.js';
import { CustomListsController } from './custom-lists.controller.js';
import type { CustomListsService } from './custom-lists.service.js';

const request = { user: { id: 'u1' } } as AuthenticatedRequest;
const L = '6f1e0f0e-5d3c-4b7a-9d52-0a1f3c2b7e11';
const I = '0b2d6a54-1c3e-4f8a-8d7b-5e9a1c2d3f40';

function setup() {
  const service = {
    list: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue({ id: L }),
    update: vi.fn().mockResolvedValue({ id: L }),
    archive: vi.fn().mockResolvedValue(undefined),
    items: vi.fn().mockResolvedValue([]),
    createItem: vi.fn().mockResolvedValue({ id: I }),
    updateItem: vi.fn().mockResolvedValue({ id: I }),
    archiveItem: vi.fn().mockResolvedValue(undefined),
  };
  return {
    service,
    controller: new CustomListsController(
      service as unknown as CustomListsService,
    ),
  };
}

describe('CustomListsController', () => {
  it('passes the logged-in user and trimmed bodies to the service', async () => {
    const { controller, service } = setup();

    await controller.list(request);
    expect(service.list).toHaveBeenCalledWith('u1');
    await controller.create(request, { name: '  Suppliers ' });
    expect(service.create).toHaveBeenCalledWith('u1', { name: 'Suppliers' });
    await controller.update(request, L, { name: 'X' });
    expect(service.update).toHaveBeenCalledWith('u1', L, { name: 'X' });
    await controller.archive(request, L);
    expect(service.archive).toHaveBeenCalledWith('u1', L);
    await controller.items(request, L);
    expect(service.items).toHaveBeenCalledWith('u1', L);
    await controller.createItem(request, L, { name: ' Acme ', code: ' A-1 ' });
    expect(service.createItem).toHaveBeenCalledWith('u1', L, {
      name: 'Acme',
      code: 'A-1',
    });
    await controller.updateItem(request, L, I, { name: 'Acme', code: null });
    expect(service.updateItem).toHaveBeenCalledWith('u1', L, I, {
      name: 'Acme',
      code: null,
    });
    await controller.archiveItem(request, L, I);
    expect(service.archiveItem).toHaveBeenCalledWith('u1', L, I);
  });

  it('turns a blank code into no code', async () => {
    const { controller, service } = setup();

    await controller.createItem(request, L, { name: 'Acme', code: '   ' });

    expect(service.createItem).toHaveBeenCalledWith('u1', L, {
      name: 'Acme',
      code: null,
    });
  });

  it('answers 400 for a blank name, a name or code that is too long, a missing code or an extra field', () => {
    const { controller, service } = setup();
    const bad = [
      () => controller.create(request, { name: '   ' }),
      () => controller.create(request, { name: 'x'.repeat(121) }),
      () => controller.create(request, { name: 'A', extra: 1 }),
      () =>
        controller.createItem(request, L, { name: 'A', code: 'x'.repeat(41) }),
      () => controller.createItem(request, L, { name: 'A' }),
      () => controller.createItem(request, L, { name: '', code: null }),
    ];

    for (const call of bad) expect(call).toThrow(BadRequestException);
    expect(service.create).not.toHaveBeenCalled();
    expect(service.createItem).not.toHaveBeenCalled();
  });

  it('answers 404 when an id is not an id', () => {
    const { controller, service } = setup();

    expect(() => controller.update(request, 'nope', { name: 'A' })).toThrow(
      NotFoundException,
    );
    expect(() => controller.items(request, 'nope')).toThrow(NotFoundException);
    expect(() => controller.archiveItem(request, L, 'nope')).toThrow(
      NotFoundException,
    );
    expect(service.update).not.toHaveBeenCalled();
  });
});
