Files from the development version of three.js (github.com/mrdoob/three.js, commit 3927a1f, MIT, see LICENSE), used by
Vice Studio together with r187 (ui/vendor/three187). Modified in December 2026 for Vice Versa:
  compat-r187.js              added: clampHalfFloat from src/nodes/utils/PostProcessingUtils.js
  tsl/display/TAAUNode.js     imports clampHalfFloat from compat-r187.js; reads the previous frame with a Catmull-Rom
                              filter and weights neighboring colors by distance
  tsl/display/SSRNode.js      from r187, with depth tiles that skip empty ray steps
  lighting/vxgi/VXGINode.js   with a resolutionScale setting
