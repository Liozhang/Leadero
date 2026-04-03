/**
 * Zotero global type augmentations
 */

// Augment the _Zotero interface for event methods
declare namespace Zotero {
  interface _Zotero {
    notify(event: string, data?: any): void;
    on(event: string, callback: (event: string, type: string, ids: (string | number)[], extraData: { [key: string]: any }) => void): void;
    off(event: string, callback: (event: string, type: string, ids: (string | number)[], extraData: { [key: string]: any }) => void): void;

    // Additional Zotero API methods
    getSelectedCollection?(): any;
    getGlobal?(key: string): any;
  }

  const notify: (event: string, data?: any) => void;
  const on: (event: string, callback: (event: string, type: string, ids: (string | number)[], extraData: { [key: string]: any }) => void) => void;
  const off: (event: string, callback: (event: string, type: string, ids: (string | number)[], extraData: { [key: string]: any }) => void) => void;
  const getGlobal: (key: string) => any;
  const getSelectedCollection: () => any;

  // Augment Item instance type with getDisplayName method
  interface Item {
    getDisplayName(): string;
  }
}

// Augment _ZoteroTypes.FullText interface to add getItemText method
declare namespace _ZoteroTypes {
  interface FullText {
    getItemText(attachment: any): Promise<string>;
  }
}

// ZoteroPane global (window.ZoteroPane)
declare const ZoteroPane: {
  getSelectedCollection?(): any;
};
