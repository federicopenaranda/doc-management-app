import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../auth/auth.model.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { parseBody } from '../common/validation.js';
import type { CustomList, CustomListItem } from './custom-list.model.js';
import { CustomListsService } from './custom-lists.service.js';

const name = z.string().trim().min(1).max(120);
const listSchema = z.strictObject({ name });
const itemSchema = z.strictObject({
  name,
  // Blank means no code.
  code: z
    .string()
    .trim()
    .max(40)
    .nullable()
    .transform((code) => code || null),
});

const idSchema = z.uuid();

/** Something that is not an id cannot be a list or an item: 404, not a database error. */
function id(value: string): string {
  if (!idSchema.safeParse(value).success) {
    throw new NotFoundException('Custom list not found');
  }
  return value;
}

/** The custom lists of the logged-in admin's client. Archived, never deleted. */
@ApiExcludeController()
@Controller('custom-lists')
@UseGuards(JwtAuthGuard)
export class CustomListsController {
  constructor(private readonly lists: CustomListsService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest): Promise<CustomList[]> {
    return this.lists.list(request.user.id);
  }

  @Post()
  @HttpCode(201)
  create(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<CustomList> {
    return this.lists.create(request.user.id, parseBody(listSchema, body));
  }

  @Put(':id')
  update(
    @Req() request: AuthenticatedRequest,
    @Param('id') listId: string,
    @Body() body: unknown,
  ): Promise<CustomList> {
    return this.lists.update(
      request.user.id,
      id(listId),
      parseBody(listSchema, body),
    );
  }

  @Post(':id/archive')
  @HttpCode(204)
  archive(
    @Req() request: AuthenticatedRequest,
    @Param('id') listId: string,
  ): Promise<void> {
    return this.lists.archive(request.user.id, id(listId));
  }

  @Get(':id/items')
  items(
    @Req() request: AuthenticatedRequest,
    @Param('id') listId: string,
  ): Promise<CustomListItem[]> {
    return this.lists.items(request.user.id, id(listId));
  }

  @Post(':id/items')
  @HttpCode(201)
  createItem(
    @Req() request: AuthenticatedRequest,
    @Param('id') listId: string,
    @Body() body: unknown,
  ): Promise<CustomListItem> {
    return this.lists.createItem(
      request.user.id,
      id(listId),
      parseBody(itemSchema, body),
    );
  }

  @Put(':id/items/:itemId')
  updateItem(
    @Req() request: AuthenticatedRequest,
    @Param('id') listId: string,
    @Param('itemId') itemId: string,
    @Body() body: unknown,
  ): Promise<CustomListItem> {
    return this.lists.updateItem(
      request.user.id,
      id(listId),
      id(itemId),
      parseBody(itemSchema, body),
    );
  }

  @Post(':id/items/:itemId/archive')
  @HttpCode(204)
  archiveItem(
    @Req() request: AuthenticatedRequest,
    @Param('id') listId: string,
    @Param('itemId') itemId: string,
  ): Promise<void> {
    return this.lists.archiveItem(request.user.id, id(listId), id(itemId));
  }
}
