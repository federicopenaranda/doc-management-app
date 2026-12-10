import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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
import { fileName } from './document-entry.schema.js';
import { AttachmentsService } from './attachments.service.js';

const idSchema = z.uuid();

/** `POST /documents/:id/attachments`: the file itself goes straight to the bucket with the signed link. */
const announceSchema = z.strictObject({
  fieldKey: z.string().min(1).max(100),
  name: fileName,
  contentType: z.string().min(1).max(255),
  size: z.number().int().min(1),
});

/** The files of the `file` fields of a document: editors and admins (the service checks). */
@ApiExcludeController()
@Controller('documents/:id/attachments')
@UseGuards(JwtAuthGuard)
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Post()
  announce(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const documentId = this.uuid(id, 'Document not found');
    return this.attachments.announce(
      request.user.id,
      documentId,
      parseBody(announceSchema, body),
    );
  }

  @Post(':attId/confirm')
  @HttpCode(204)
  confirm(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('attId') attId: string,
  ): Promise<void> {
    return this.attachments.confirm(
      request.user.id,
      this.uuid(id, 'Document not found'),
      this.uuid(attId, 'File not found'),
    );
  }

  @Delete(':attId')
  @HttpCode(204)
  remove(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('attId') attId: string,
  ): Promise<void> {
    return this.attachments.remove(
      request.user.id,
      this.uuid(id, 'Document not found'),
      this.uuid(attId, 'File not found'),
    );
  }

  @Get(':attId/view-url')
  viewUrl(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('attId') attId: string,
  ): Promise<{ url: string }> {
    return this.attachments.viewUrl(
      request.user.id,
      this.uuid(id, 'Document not found'),
      this.uuid(attId, 'File not found'),
    );
  }

  /** Something that is not an id cannot exist: 404, not a database error. */
  private uuid(value: string, message: string): string {
    if (!idSchema.safeParse(value).success)
      throw new NotFoundException(message);
    return value;
  }
}
