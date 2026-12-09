import {
  Body,
  Controller,
  Get,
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
import { entrySchema, updateSchema } from './document-entry.schema.js';
import { DocumentEntryService } from './document-entry.service.js';
import type {
  CreatedDocument,
  EditDocumentForm,
  NewDocumentForm,
} from './document.model.js';

const idSchema = z.uuid();

/** Adding documents from a type's published form: editors and admins (the service checks). */
@ApiExcludeController()
@Controller('documents')
@UseGuards(JwtAuthGuard)
export class DocumentEntryController {
  constructor(private readonly entries: DocumentEntryService) {}

  @Get('new/:typeId')
  newForm(
    @Req() request: AuthenticatedRequest,
    @Param('typeId') typeId: string,
  ): Promise<NewDocumentForm> {
    // Something that is not an id cannot be a type: 404, not a database error.
    if (!idSchema.safeParse(typeId).success) {
      throw new NotFoundException('Document type not found');
    }
    return this.entries.newForm(request.user.id, typeId);
  }

  @Get(':id/edit')
  editForm(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ): Promise<EditDocumentForm> {
    return this.entries.editForm(request.user.id, this.documentId(id));
  }

  @Put(':id')
  update(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<void> {
    const documentId = this.documentId(id);
    const { values } = parseBody(updateSchema, body);
    return this.entries.update(request.user.id, documentId, values);
  }

  /** Something that is not an id cannot be a document: 404, not a database error. */
  private documentId(id: string): string {
    if (!idSchema.safeParse(id).success) {
      throw new NotFoundException('Document not found');
    }
    return id;
  }

  @Post()
  create(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<CreatedDocument> {
    return this.entries.create(request.user.id, parseBody(entrySchema, body));
  }
}
