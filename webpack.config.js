import path from 'path';
import { fileURLToPath } from 'url';
import webpack from 'webpack';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default (env, argv) => {
  const mode = argv.mode || 'production';

  return {
    mode,
    target: 'web',
    cache: false,
    entry: './src/react/index.tsx',
    devtool: mode === 'development' ? 'inline-source-map' : false,
    output: {
      path: path.resolve(__dirname, '.scaffold', 'build', 'addon', 'content'),
      filename: 'reactBundle.js',
      library: 'LeaderoReact',
      libraryTarget: 'umd',
      globalObject: 'this',
      umdNamedDefine: true,
    },
    module: {
      rules: [
        {
          test: /\.(js|jsx|ts|tsx)$/,
          exclude: /node_modules/,
          use: {
            loader: 'babel-loader',
            options: {
              presets: [
                ['@babel/preset-env', { targets: { esmodules: false } }],
                '@babel/preset-react',
                '@babel/preset-typescript',
              ],
            },
          },
        },
        {
          test: /\.css$/,
          type: 'asset/source',
        },
      ],
    },
    resolve: {
      extensions: ['.js', '.jsx', '.ts', '.tsx'],
    },
    plugins: [
      new webpack.DefinePlugin({
        'process.env.NODE_ENV': JSON.stringify(mode),
      }),
    ],
  };
};
