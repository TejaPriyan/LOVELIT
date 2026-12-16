// Files that `npm run build` writes into web/generated/. They do not exist in a fresh checkout, so the
// type check needs to know their shape without them.

declare module '*/generated/home-art.json' {
  const value: Record<string, unknown>;
  export default value;
}

declare module '*/generated/home-demo.json' {
  const value: { doc: unknown; assets: Record<string, unknown> };
  export default value;
}
