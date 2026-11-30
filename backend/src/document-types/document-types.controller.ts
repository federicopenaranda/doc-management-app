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
import {
  DOCUMENT_TYPE_KINDS,
  type DocumentType,
} from './document-type.model.js';
import { DocumentTypesService } from './document-types.service.js';

const documentTypeSchema = z.strictObject({
  name: z.string().trim().min(1).max(255),
  documentType: z.enum(DOCUMENT_TYPE_KINDS),
});

const idSchema = z.uuid();

/** Something that is not an id cannot be a document type: 404, not a database error. */
function typeId(id: string): string {
  if (!idSchema.safeParse(id).success) {
    throw new NotFoundException('Document type not found');
  }
  return id;
}

/** The document types of the logged-in admin's client. Archived, never deleted. */
@ApiExcludeController()
@Controller('document-types')
@UseGuards(JwtAuthGuard)
export class DocumentTypesController {
  constructor(private readonly documentTypes: DocumentTypesService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest): Promise<DocumentType[]> {
    return this.documentTypes.list(request.user.id);
  }

  @Post()
  @HttpCode(201)
  create(
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<DocumentType> {
    return this.documentTypes.create(
      request.user.id,
      parseBody(documentTypeSchema, body),
    );
  }

  @Put(':id')
  update(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<DocumentType> {
    return this.documentTypes.update(
      request.user.id,
      typeId(id),
      parseBody(documentTypeSchema, body),
    );
  }

  @Post(':id/enable')
  @HttpCode(200)
  enable(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ): Promise<DocumentType> {
    return this.documentTypes.setEnabled(request.user.id, typeId(id), true);
  }

  @Post(':id/disable')
  @HttpCode(200)
  disable(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ): Promise<DocumentType> {
    return this.documentTypes.setEnabled(request.user.id, typeId(id), false);
  }

  @Post(':id/archive')
  @HttpCode(204)
  archive(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ): Promise<void> {
    return this.documentTypes.archive(request.user.id, typeId(id));
  }
}
