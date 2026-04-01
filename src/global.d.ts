// Global type declarations stub
declare module 'bun:bundle' {
  export function feature(name: string): boolean;
}

declare module 'bun:ffi' {
  export function dlopen(path: string, symbols: any): any;
  export const ptr: any;
  export const CString: any;
  export const FFIType: any;
}

declare module '*.node' {
  const content: any;
  export default content;
}

declare module '*.md' {
  const content: string;
  export default content;
}

declare module '*.txt' {
  const content: string;
  export default content;
}
