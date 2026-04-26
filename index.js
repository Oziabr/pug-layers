'use strict';

const pug   = require('pug');
const fs    = require('fs');
const path  = require('path');
const debug = require('debug')('express:pug-layers');

module.exports = function pugLayers(req, res, next) {
  const app      = req.app;
  const viewsDir = app.get('views');
  const ext      = '.' + app.get('view engine');

  app.response.render = function (view, locals) {
    const match = view.match(/^(.+):(\d+)$/);
    const [file, layer] = match ? [match[1], +match[2]] : [view, null];
    const filename = path.join(viewsDir, path.extname(file) ? file : file + ext);
    const cacheKey = layer !== null ? `${filename}:${layer}` : filename;

    if (!pug.cache[cacheKey]) {
      const src = fs.readFileSync(filename, 'utf8');
      pug.cache[cacheKey] = pug.compile(src, {
        filename,
        plugins: layer !== null ? [{
          preCodeGen(ast) {
            const blocks = [];
            (function find(node) {
              if (node.type === 'NamedBlock') blocks.push(node);
              (node.nodes || []).forEach(find);
              if (node.block) find(node.block);
            })(ast);
            const target = blocks[blocks.length - 1 - layer] || blocks[0];
            debug('%s layer=%d blocks=[%s] -> "%s"', path.basename(filename), layer, blocks.map(b => b.name).join(', '), target.name);
            ast.nodes = target.nodes;
            return ast;
          }
        }] : []
      });
    }

    this.send(pug.cache[cacheKey](locals ?? {}));
  };

  next();
};
