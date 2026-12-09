/** A custom list of the logged-in admin's client. Archived lists never come back from the API. */
export interface CustomList {
  id: string;
  name: string;
  /** Items that are not archived. */
  itemCount: number;
  createdAt: string;
  updatedAt: string;
  /** Name of who created it; null when nobody is recorded. */
  createdByName: string | null;
  updatedByName: string | null;
}

export interface CustomListItem {
  id: string;
  name: string;
  /** The item's own short code, when it has one. */
  code: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What the list form sends. */
export interface CustomListInput {
  name: string;
}

/** What the item form sends; no code is `null`. */
export interface CustomListItemInput {
  name: string;
  code: string | null;
}

/** What the name (and code) dialog is opened with; `save` rejects with the HttpErrorResponse, a 409 names its `field`. */
export interface CustomListDialogData {
  title: string;
  withCode: boolean;
  name: string;
  code: string | null;
  save: (input: CustomListItemInput) => Promise<unknown>;
}
