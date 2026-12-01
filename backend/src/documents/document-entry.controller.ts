import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../auth/auth.model.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { parseBody } from '../common/validation.js';
import { entrySchema } from './document-entry.schema.js';
import { DocumentEntryService } from './document-entry.service.js';
import type { CreatedDocument, NewDocumentForm } from './document.model.js';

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

  @Post()
  create(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<CreatedDocument> {
    return this.entries.create(request.user.id, parseBody(entrySchema, body));
  }
}
