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
import type { AuthenticatedRequest } from '../../auth/auth.model.js';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard.js';
import { parseBody } from '../../common/validation.js';
import type { Form, FormVersionSummary } from './form.model.js';
import { FormsService } from './forms.service.js';

// The definition itself is checked by the service (its structure has its own schema).
const draftSchema = z.strictObject({
  definition: z.record(z.string(), z.unknown()),
  baseUpdatedAt: z.iso.datetime().nullable(),
});

const idSchema = z.uuid();

function typeId(id: string): string {
  if (!idSchema.safeParse(id).success) {
    throw new NotFoundException('Document type not found');
  }
  return id;
}

/** The form of a document type: the draft the designer edits, and its published versions. */
@ApiExcludeController()
@Controller('document-types/:id/form')
@UseGuards(JwtAuthGuard)
export class FormsController {
  constructor(private readonly forms: FormsService) {}

  @Get()
  get(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ): Promise<{
    draft: Form | null;
    published: Form | null;
    usedKeys: string[];
  }> {
    return this.forms.get(request.user.id, typeId(id));
  }

  @Put('draft')
  saveDraft(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<Form> {
    const type = typeId(id);
    const { definition, baseUpdatedAt } = parseBody(draftSchema, body);
    return this.forms.saveDraft(
      request.user.id,
      type,
      definition,
      baseUpdatedAt,
    );
  }

  @Post('publish')
  @HttpCode(200)
  publish(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ): Promise<Form> {
    return this.forms.publish(request.user.id, typeId(id));
  }

  @Get('versions')
  versions(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ): Promise<FormVersionSummary[]> {
    return this.forms.versions(request.user.id, typeId(id));
  }
}
