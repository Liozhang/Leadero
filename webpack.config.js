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
    /* dev 模式 = 快速迭代（不压缩 + 可读名），但必须部署安全：
       2026-08-26 实锤事故——inline-source-map 产 21MB 包（17MB base64 内嵌）
       部署到 chrome:// 后 Hub 样式布局全崩，同源码生产包（2.4MB）正常。
       故 dev 一律：① 外置 source map（.map 文件 devtools 懒加载，JS 本体瘦）
       ② React 走生产构建（NODE_ENV=production，消除 dev 运行时行为差异）。 */
    devtool: mode === "development" ? "source-map" : false,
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
        // dev 模式也注入 production：React 按 prod 运行时编译（行为与部署态
        // 一致，见文件头 devtool 注释）；webpack mode=development 的内置注入
        // 会被本条覆盖。调试符号仍可读（未压缩 + 外置 map）。
        "process.env.NODE_ENV": JSON.stringify("production"),
      }),
    ],
  };
};
