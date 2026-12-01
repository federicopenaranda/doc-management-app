import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { UsersRepository } from '../auth/users.repository.js';
import type { DocumentTypesRepository } from './document-types.repository.js';
import { DocumentTypesService } from './document-types.service.js';

const type = { id: 't1', name: 'Invoice' };
const input = { name: 'Invoice', documentType: 'record' as const };

function setup(
  clientId: string | null = 'c1',
  access: { clientId: string; storageFolder: string } | null = clientId
    ? { clientId, storageFolder: 'acme' }
    : null,
) {
  const repo = {
    list: vi.fn().mockResolvedValue([type]),
    create: vi.fn().mockResolvedValue({ status: 'ok', documentType: type }),
    update: vi.fn().mockResolvedValue({ status: 'ok', documentType: type }),
    setEnabled: vi.fn().mockResolvedValue(type),
    archive: vi.fn().mockResolvedValue(true),
  };
  const users = {
    adminClientOf: vi.fn().mockResolvedValue(clientId),
    documentsAccessOf: vi.fn().mockResolvedValue(access),
  };
  const service = new DocumentTypesService(
    users as unknown as UsersRepository,
    repo as unknown as DocumentTypesRepository,
  );
  return { service, repo, users };
}

describe('DocumentTypesService', () => {
  it('works inside the client of the admin', async () => {
    const { service, repo, users } = setup();

    expect(await service.list('u1')).toEqual([type]);
    expect(users.documentsAccessOf).toHaveBeenCalledWith('u1');
    expect(repo.list).toHaveBeenCalledWith('c1');

    await service.create('u1', input);
    expect(repo.create).toHaveBeenCalledWith('c1', input, 'u1');
    await service.update('u1', 't1', input);
    expect(repo.update).toHaveBeenCalledWith('c1', 't1', input, 'u1');
    await service.setEnabled('u1', 't1', false);
    expect(repo.setEnabled).toHaveBeenCalledWith('c1', 't1', false, 'u1');
    await service.archive('u1', 't1');
    expect(repo.archive).toHaveBeenCalledWith('c1', 't1', 'u1');
  });

  it('refuses anyone who is not an admin of an active client, touching nothing', async () => {
    const { service, repo } = setup(null);

    await expect(service.list('u1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.create('u1', input)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.archive('u1', 't1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(repo.list).not.toHaveBeenCalled();
    expect(repo.create).not.toHaveBeenCalled();
    expect(repo.archive).not.toHaveBeenCalled();
  });

  it('lets an editor (who may add documents) list the types but not change them', async () => {
    const { service, repo } = setup(null, {
      clientId: 'c1',
      storageFolder: 'acme',
    });

    expect(await service.list('u1')).toEqual([type]);
    expect(repo.list).toHaveBeenCalledWith('c1');
    await expect(service.create('u1', input)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.setEnabled('u1', 't1', true)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('answers 409 for a name already used in the client', async () => {
    const { service, repo } = setup();
    repo.create.mockResolvedValue({ status: 'taken' });

    await expect(service.create('u1', input)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('answers 404 for a type that is not in the client', async () => {
    const { service, repo } = setup();
    repo.update.mockResolvedValue({ status: 'not-found' });
    repo.setEnabled.mockResolvedValue(null);
    repo.archive.mockResolvedValue(false);

    await expect(service.update('u1', 't9', input)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.setEnabled('u1', 't9', true)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.archive('u1', 't9')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
