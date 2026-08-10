import path from "path";
import { fileURLToPath } from "url";
import webpack from "webpack";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const __filename = fileURLToPath(import.meta.url);

export default (env, argv) => {
  const mode = argv.mode || "production";

  return {
    mode,
    target: "web",
    cache: {
      type: "filesystem",
      buildDependencies: {
        config: [__filename],
      },
    },
    entry: ["./src/react/utils/gcsGuard.ts", "./src/react/index.tsx"],
    devtool: mode === "development" ? "inline-source-map" : false,
    output: {
      path: path.resolve(__dirname, ".scaffold", "build", "addon", "content"),
      filename: "reactBundle.js",
      library: "LeaderoReact",
      libraryTarget: "umd",
      globalObject: "this",
      umdNamedDefine: true,
    },
    module: {
      rules: [
        {
          test: /\.(js|jsx|ts|tsx)$/,
          exclude: /node_modules/,
          use: {
            loader: "esbuild-loader",
            options: {
              target: "firefox140",
              jsx: "automatic",
              tsconfigRaw: '{ "compilerOptions": { "jsx": "react-jsx" } }',
            },
          },
        },
        {
          test: /\.css$/,
          type: "asset/source",
          exclude: /katex-bundled\.css$/,
          use:
            mode === "production"
              ? [
                  {
                    loader: path.resolve(
                      __dirname,
                      "scripts/css-minify-loader.cjs",
                    ),
                  },
                ]
              : [],
        },
      ],
    },
    resolve: {
      extensions: [".js", ".jsx", ".ts", ".tsx"],
      alias: {
        "@": path.resolve(__dirname, "src", "react"),
      },
    },
    plugins: [
      new webpack.DefinePlugin({
        "process.env.NODE_ENV": JSON.stringify(mode),
      }),
    ],
  };
};
