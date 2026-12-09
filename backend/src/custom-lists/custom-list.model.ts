/** A custom list of the logged-in admin's client. Archived lists never come back from the API. */
export interface CustomList {
  id: string;
  name: string;
  /** Items that are not archived. */
  itemCount: number;
  createdAt: Date;
  updatedAt: Date;
  /** Name of who created it; null when nobody is recorded. */
  createdByName: string | null;
  updatedByName: string | null;
}

export interface CustomListItem {
  id: string;
  name: string;
  /** The item's own short code, when it has one. */
  code: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CustomListInput {
  name: string;
}

export interface CustomListItemInput {
  name: string;
  code: string | null;
}

export type CustomListSaveResult =
  | { status: 'ok'; list: CustomList }
  | { status: 'taken' }
  | { status: 'not-found' };

export type CustomListItemSaveResult =
  | { status: 'ok'; item: CustomListItem }
  | { status: 'name-taken' }
  | { status: 'code-taken' }
  | { status: 'not-found' };

/** What someone filling in a document can pick: an active item of a list. */
export interface ListChoice {
  id: string;
  name: string;
  code: string | null;
}
