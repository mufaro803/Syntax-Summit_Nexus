declare module "gradient-string" {
  interface GradientString {
    (strings: TemplateStringsArray, ...values: any[]): string;
    (str: string): string;
  }

  function gradient(...colors: string[]): GradientString;
  function gradient(colors: string[]): GradientString;

  export = gradient;
}