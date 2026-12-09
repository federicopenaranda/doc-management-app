import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UsersRepository } from '../auth/users.repository.js';
import type {
  CustomList,
  CustomListInput,
  CustomListItem,
  CustomListItemInput,
  CustomListItemSaveResult,
  CustomListSaveResult,
} from './custom-list.model.js';
import { CustomListsRepository } from './custom-lists.repository.js';

const NOT_FOUND = 'Custom list not found';

function taken(field: 'name' | 'code'): ConflictException {
  return new ConflictException({
    message: `Another ${field === 'name' ? 'one' : 'item of this list'} already has this ${field}`,
    field,
  });
}

function savedList(result: CustomListSaveResult): CustomList {
  if (result.status === 'not-found') throw new NotFoundException(NOT_FOUND);
  if (result.status === 'taken') throw taken('name');
  return result.list;
}

function savedItem(result: CustomListItemSaveResult): CustomListItem {
  if (result.status === 'not-found') throw new NotFoundException(NOT_FOUND);
  if (result.status === 'name-taken') throw taken('name');
  if (result.status === 'code-taken') throw taken('code');
  return result.item;
}

/** Only an admin of an active client manages its custom lists, and only that client's. */
@Injectable()
export class CustomListsService {
  constructor(
    private readonly users: UsersRepository,
    private readonly lists: CustomListsRepository,
  ) {}

  async list(userId: string): Promise<CustomList[]> {
    return this.lists.list(await this.clientOf(userId));
  }

  async create(userId: string, input: CustomListInput): Promise<CustomList> {
    return savedList(
      await this.lists.create(await this.clientOf(userId), input, userId),
    );
  }

  async update(
    userId: string,
    id: string,
    input: CustomListInput,
  ): Promise<CustomList> {
    return savedList(
      await this.lists.update(await this.clientOf(userId), id, input, userId),
    );
  }

  async archive(userId: string, id: string): Promise<void> {
    const clientId = await this.clientOf(userId);
    if (!(await this.lists.archive(clientId, id, userId))) {
      throw new NotFoundException(NOT_FOUND);
    }
  }

  async items(userId: string, listId: string): Promise<CustomListItem[]> {
    const items = await this.lists.items(await this.clientOf(userId), listId);
    if (!items) throw new NotFoundException(NOT_FOUND);
    return items;
  }

  async createItem(
    userId: string,
    listId: string,
    input: CustomListItemInput,
  ): Promise<CustomListItem> {
    return savedItem(
      await this.lists.createItem(
        await this.clientOf(userId),
        listId,
        input,
        userId,
      ),
    );
  }

  async updateItem(
    userId: string,
    listId: string,
    itemId: string,
    input: CustomListItemInput,
  ): Promise<CustomListItem> {
    return savedItem(
      await this.lists.updateItem(
        await this.clientOf(userId),
        listId,
        itemId,
        input,
        userId,
      ),
    );
  }

  async archiveItem(
    userId: string,
    listId: string,
    itemId: string,
  ): Promise<void> {
    const clientId = await this.clientOf(userId);
    if (!(await this.lists.archiveItem(clientId, listId, itemId, userId))) {
      throw new NotFoundException(NOT_FOUND);
    }
  }

  private async clientOf(userId: string): Promise<string> {
    const clientId = await this.users.adminClientOf(userId);
    if (!clientId) throw new ForbiddenException();
    return clientId;
  }
}
