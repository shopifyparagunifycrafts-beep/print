// The package publishes no types for bundler resolution; only raw() is used here.
declare module "bwip-js" {
  const bwipjs: { raw(options: { bcid: string; text: string }): unknown };
  export default bwipjs;
}
