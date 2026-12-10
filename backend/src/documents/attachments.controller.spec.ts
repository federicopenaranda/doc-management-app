import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.model.js';
import { AttachmentsController } from './attachments.controller.js';
import type { AttachmentsService } from './attachments.service.js';

const request = { user: { id: 'u1' } } as AuthenticatedRequest;
const DOC = '8b3f0f0e-5d3c-4b7a-9d52-0a1f3c2b7e11';
const ATT = '9c4a1f0e-5d3c-4b7a-9d52-0a1f3c2b7e11';
const body = {
  fieldKey: 'contract',
  name: 'c.pdf',
  contentType: 'application/pdf',
  size: 1000,
};

function setup() {
  const announce = vi.fn().mockResolvedValue({ id: ATT, upload: {} });
  const confirm = vi.fn().mockResolvedValue(undefined);
  const remove = vi.fn().mockResolvedValue(undefined);
  const viewUrl = vi.fn().mockResolvedValue({ url: 'https://x' });
  return {
    announce,
    confirm,
    remove,
    viewUrl,
    controller: new AttachmentsController({
      announce,
      confirm,
      remove,
      viewUrl,
    } as unknown as AttachmentsService),
  };
}

describe('AttachmentsController', () => {
  it('announces an attachment from a valid body', async () => {
    const { controller, announce } = setup();

    expect(await controller.announce(request, DOC, body)).toEqual({
      id: ATT,
      upload: {},
    });
    expect(announce).toHaveBeenCalledWith('u1', DOC, body);
  });

  it('refuses a body with extra keys, a bad name or no size', () => {
    const { controller, announce } = setup();

    expect(() =>
      controller.announce(request, DOC, { ...body, extra: 1 }),
    ).toThrow(BadRequestException);
    expect(() =>
      controller.announce(request, DOC, { ...body, name: '../x.pdf' }),
    ).toThrow(BadRequestException);
    expect(() =>
      controller.announce(request, DOC, { ...body, size: 0 }),
    ).toThrow(BadRequestException);
    expect(announce).not.toHaveBeenCalled();
  });

  it('confirms, removes and opens an attachment', async () => {
    const { controller, confirm, remove, viewUrl } = setup();

    await controller.confirm(request, DOC, ATT);
    await controller.remove(request, DOC, ATT);
    expect(await controller.viewUrl(request, DOC, ATT)).toEqual({
      url: 'https://x',
    });

    expect(confirm).toHaveBeenCalledWith('u1', DOC, ATT);
    expect(remove).toHaveBeenCalledWith('u1', DOC, ATT);
    expect(viewUrl).toHaveBeenCalledWith('u1', DOC, ATT);
  });

  it('answers 404 for ids that are not ids', () => {
    const { controller, announce, confirm } = setup();

    expect(() => controller.announce(request, 'x', body)).toThrow(
      NotFoundException,
    );
    expect(() => controller.confirm(request, DOC, 'x')).toThrow(
      NotFoundException,
    );
    expect(() => controller.remove(request, 'x', ATT)).toThrow(
      NotFoundException,
    );
    expect(() => controller.viewUrl(request, DOC, 'x')).toThrow(
      NotFoundException,
    );
    expect(announce).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });
});
