import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UsersRepository } from '../../auth/users.repository.js';
import { CustomListsRepository } from '../../custom-lists/custom-lists.repository.js';
import { parseBody } from '../../common/validation.js';
import { DocumentTypesRepository } from '../document-types.repository.js';
import {
  definitionSchema,
  historyProblems,
  listIdsOf,
  listProblems,
  publishProblems,
  usedKeys,
} from './form-definition.js';
import type { Form, FormProblem, FormVersionSummary } from './form.model.js';
import { FormsRepository } from './forms.repository.js';

const CHANGED_ELSEWHERE = new ConflictException({
  errors: [
    {
      errorCode: 'changed-elsewhere',
      message: 'This form was changed elsewhere; reload it',
    },
  ],
});

/** 409 listing each problem; `field` is the field or tab it is about. */
function problemsConflict(problems: FormProblem[]): ConflictException {
  return new ConflictException({
    errors: problems.map((p) => ({
      errorCode: p.code,
      message: p.message,
      field: p.fieldId ?? p.tabId,
    })),
  });
}

/** The form designer's rules: only an admin of the type's client, Draft + Publish, published versions never change. */
@Injectable()
export class FormsService {
  constructor(
    private readonly users: UsersRepository,
    private readonly types: DocumentTypesRepository,
    private readonly forms: FormsRepository,
    private readonly customLists: CustomListsRepository,
  ) {}

  async get(
    userId: string,
    typeId: string,
  ): Promise<{
    draft: Form | null;
    published: Form | null;
    usedKeys: string[];
  }> {
    await this.access(userId, typeId);
    const [draft, published, history] = await Promise.all([
      this.forms.draft(typeId),
      this.forms.latestPublished(typeId),
      this.forms.publishedDefinitions(typeId),
    ]);
    return { draft, published, usedKeys: usedKeys(history) };
  }

  /**
   * Saves the draft. `baseUpdatedAt` is the time of the version the page edits (its draft, or the published version it started
   * from, or null for a type with no form): anything else means someone changed or published the form since.
   */
  async saveDraft(
    userId: string,
    typeId: string,
    body: unknown,
    baseUpdatedAt: string | null,
  ): Promise<Form> {
    await this.access(userId, typeId);
    const definition = parseBody(definitionSchema, body);
    const [draft, published, history] = await Promise.all([
      this.forms.draft(typeId),
      this.forms.latestPublished(typeId),
      this.forms.publishedDefinitions(typeId),
    ]);
    const problems = historyProblems(definition, history);
    if (problems.length > 0) throw problemsConflict(problems);

    const current = draft ?? published;
    const expected = current ? current.updatedAt.getTime() : null;
    const given = baseUpdatedAt === null ? null : Date.parse(baseUpdatedAt);
    if (expected !== given) throw CHANGED_ELSEWHERE;

    const saved = draft
      ? await this.forms.updateDraft(
          typeId,
          definition,
          draft.updatedAt,
          userId,
        )
      : await this.forms.insertDraft(typeId, definition, userId);
    if (!saved) throw CHANGED_ELSEWHERE;
    return saved;
  }

  async publish(userId: string, typeId: string): Promise<Form> {
    const clientId = await this.access(userId, typeId);
    const [draft, history] = await Promise.all([
      this.forms.draft(typeId),
      this.forms.publishedDefinitions(typeId),
    ]);
    if (!draft) throw new NotFoundException('There is no draft to publish');
    const available = await this.customLists.activeListIds(
      clientId,
      listIdsOf(draft.definition),
    );
    const problems = [
      ...publishProblems(draft.definition),
      ...historyProblems(draft.definition, history),
      ...listProblems(draft.definition, new Set(available)),
    ];
    if (problems.length > 0) throw problemsConflict(problems);
    const published = await this.forms.publish(typeId, draft.updatedAt, userId);
    if (!published) throw CHANGED_ELSEWHERE;
    return published;
  }

  async versions(
    userId: string,
    typeId: string,
  ): Promise<FormVersionSummary[]> {
    await this.access(userId, typeId);
    return this.forms.versions(typeId);
  }

  /** The admin's client, once the type is known to be one of its own. */
  private async access(userId: string, typeId: string): Promise<string> {
    const clientId = await this.users.adminClientOf(userId);
    if (!clientId) throw new ForbiddenException();
    if (!(await this.types.exists(clientId, typeId))) {
      throw new NotFoundException('Document type not found');
    }
    return clientId;
  }
}
