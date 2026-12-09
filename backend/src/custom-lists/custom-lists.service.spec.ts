import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { UsersRepository } from '../auth/users.repository.js';
import type { CustomListsRepository } from './custom-lists.repository.js';
import { CustomListsService } from './custom-lists.service.js';

const list = { id: 'l1', name: 'Suppliers' };
const item = { id: 'i1', name: 'Acme', code: null };
const itemInput = { name: 'Acme', code: null };

function setup(clientId: string | null = 'c1') {
  const repo = {
    list: vi.fn().mockResolvedValue([list]),
    create: vi.fn().mockResolvedValue({ status: 'ok', list }),
    update: vi.fn().mockResolvedValue({ status: 'ok', list }),
    archive: vi.fn().mockResolvedValue(true),
    items: vi.fn().mockResolvedValue([item]),
    createItem: vi.fn().mockResolvedValue({ status: 'ok', item }),
    updateItem: vi.fn().mockResolvedValue({ status: 'ok', item }),
    archiveItem: vi.fn().mockResolvedValue(true),
  };
  const users = { adminClientOf: vi.fn().mockResolvedValue(clientId) };
  const service = new CustomListsService(
    users as unknown as UsersRepository,
    repo as unknown as CustomListsRepository,
  );
  return { service, repo, users };
}

describe('CustomListsService', () => {
  it('works inside the client of the admin', async () => {
    const { service, repo, users } = setup();

    expect(await service.list('u1')).toEqual([list]);
    expect(users.adminClientOf).toHaveBeenCalledWith('u1');
    expect(repo.list).toHaveBeenCalledWith('c1');

    await service.create('u1', { name: 'Suppliers' });
    expect(repo.create).toHaveBeenCalledWith('c1', { name: 'Suppliers' }, 'u1');
    await service.update('u1', 'l1', { name: 'X' });
    expect(repo.update).toHaveBeenCalledWith('c1', 'l1', { name: 'X' }, 'u1');
    await service.archive('u1', 'l1');
    expect(repo.archive).toHaveBeenCalledWith('c1', 'l1', 'u1');
    expect(await service.items('u1', 'l1')).toEqual([item]);
    await service.createItem('u1', 'l1', itemInput);
    expect(repo.createItem).toHaveBeenCalledWith('c1', 'l1', itemInput, 'u1');
    await service.updateItem('u1', 'l1', 'i1', itemInput);
    expect(repo.updateItem).toHaveBeenCalledWith(
      'c1',
      'l1',
      'i1',
      itemInput,
      'u1',
    );
    await service.archiveItem('u1', 'l1', 'i1');
    expect(repo.archiveItem).toHaveBeenCalledWith('c1', 'l1', 'i1', 'u1');
  });

  it('refuses anyone who is not an admin of an active client (403) before touching data', async () => {
    const { service, repo } = setup(null);
    const calls = [
      () => service.list('u1'),
      () => service.create('u1', { name: 'A' }),
      () => service.update('u1', 'l1', { name: 'A' }),
      () => service.archive('u1', 'l1'),
      () => service.items('u1', 'l1'),
      () => service.createItem('u1', 'l1', itemInput),
      () => service.updateItem('u1', 'l1', 'i1', itemInput),
      () => service.archiveItem('u1', 'l1', 'i1'),
    ];

    for (const call of calls) {
      await expect(call()).rejects.toBeInstanceOf(ForbiddenException);
    }
    for (const fn of Object.values(repo)) expect(fn).not.toHaveBeenCalled();
  });

  it("answers 404 for a list or item that is not the client's", async () => {
    const { service, repo } = setup();
    repo.update.mockResolvedValue({ status: 'not-found' });
    repo.archive.mockResolvedValue(false);
    repo.items.mockResolvedValue(null);
    repo.createItem.mockResolvedValue({ status: 'not-found' });
    repo.updateItem.mockResolvedValue({ status: 'not-found' });
    repo.archiveItem.mockResolvedValue(false);

    await expect(
      service.update('u1', 'l1', { name: 'A' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.archive('u1', 'l1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.items('u1', 'l1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      service.createItem('u1', 'l1', itemInput),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.updateItem('u1', 'l1', 'i1', itemInput),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.archiveItem('u1', 'l1', 'i1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it.each([
    ['create', 'taken', 'name'],
    ['createItem', 'name-taken', 'name'],
    ['createItem', 'code-taken', 'code'],
    ['updateItem', 'code-taken', 'code'],
  ] as const)(
    'answers 409 naming the field when %s finds %s',
    async (method, status, field) => {
      const { service, repo } = setup();
      repo[method].mockResolvedValue({ status });

      const call =
        method === 'create'
          ? service.create('u1', { name: 'A' })
          : method === 'createItem'
            ? service.createItem('u1', 'l1', itemInput)
            : service.updateItem('u1', 'l1', 'i1', itemInput);
      const error = (await call.catch((e: unknown) => e)) as ConflictException;

      expect(error).toBeInstanceOf(ConflictException);
      expect(error.getResponse()).toMatchObject({ field });
    },
  );
});
