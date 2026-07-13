/**
 * The English catalogue, and the reference for every other language.
 *
 * Two rules that matter more than they look:
 *
 *   1. Keys are NAMED FOR MEANING, not for the English words. `tool.eraser` says
 *      what it does; `tool.weftUp` would bake an English metaphor into the key.
 *
 *   2. Domain strings are NOT here. A weave's explanation lives in its JSON pack
 *      (packages/weaves), because those are the strings a textile teacher would
 *      translate, and they should not require a code change to do it.
 */
export const en = {
  app: {
    name: 'Technurah Weave CAD',
  },

  common: {
    delete: 'Delete',
    close: 'Close',
    drawingTools: 'Drawing tools',
    views: 'Views',
  },

  about: {
    button: 'About',
    buttonHint: 'About this app and its developer',
    title: 'About Technurah Weave CAD',
    blurb: 'A browser-based tool for designing, visualising and exporting woven fabric.',
    role: 'Lead Software Engineer at',
    story:
      'Built by a software engineer who trained first as a textile engineer — which is why the weaving is treated as seriously as the code.',
    education: 'Education',
    linkedin: 'Connect on LinkedIn',
    whatsapp: 'Message on WhatsApp',
    done: 'Done',
  },

  file: {
    open: 'Open…',
    openHint: 'Open a .twz project or a .wif from other weaving software',
    save: 'Save',
    saveHint: 'Save the project file',
    exportWif: 'WIF',
    exportWifHint: 'Export a WIF, readable by Fiberworks, WeavePoint and other weaving software',
    projects: 'Projects',
    projectsHint: 'Projects saved in this browser. They never leave your machine.',
    nothingSaved: 'Nothing saved yet.',
    guide: 'Guide',
    guideHint: 'Open the user guide in a new tab',
    close: 'Close',
    saving: 'saving…',
    saved: 'saved',
    opened: 'Opened “{name}”.',
  },

  tool: {
    select: 'Select',
    selectHint: 'Drag out a rectangle',
    pencil: 'Pencil',
    pencilHint: 'Paint warp up',
    eraser: 'Eraser',
    eraserHint: 'Paint weft up',
    toggle: 'Toggle',
    toggleHint: 'Flip one intersection',
    fill: 'Fill',
    fillHint: 'Flood fill a region',
    warpUp: 'Warp up',
    weftUp: 'Weft up',
  },

  edit: {
    undo: 'Undo',
    redo: 'Redo',
    undoNothing: 'Nothing to undo',
    undoLabel: 'Undo {action}',
    copy: 'Copy',
    cut: 'Cut',
    paste: 'Paste',
    duplicate: 'Duplicate',
    duplicateHint: 'Stamp the selection down again beside itself',
    selected: '{width}×{height} selected',
  },

  transform: {
    mirror: 'Mirror',
    flip: 'Flip',
    rotate: 'Rotate',
    rotateBlocked: 'A non-square selection cannot be rotated back into its own rectangle',
    invert: 'Invert',
    invertHint: 'Swap warp-up and weft-up: shows the back of the cloth',
    point: 'Point',
    pointHint: 'Mirror and append: turns a twill into a herringbone',
  },

  view: {
    fitRepeat: 'Fit repeat',
    fitRepeatHint: 'Frame one fabric repeat',
    fitCloth: 'Fit cloth',
    fitClothHint: 'Zoom out to see the pattern, not the threads',
    fitSelection: 'Fit selection',
    fitSelectionHint: 'Frame the selected part of the weave',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    actualSize: 'Click for actual size',
    grid: 'Grid',
    gridHint: 'A line between every thread',
    guides: 'Guides',
    guidesHint: 'Outline the fabric repeat: the tile that will be printed and matched',
  },

  library: {
    title: 'Weave library',
    basic: 'Basic weaves',
    twill: 'Twills',
    satin: 'Satins',
    dobby: 'Dobby',
    colour: 'Colour & weave',
    unverified: 'Generated, but not yet checked by a weaver',
    shafts: '{count} shafts',
  },

  draft: {
    title: 'Draft',
    parametric: 'parametric',
    custom: 'custom',
    customHint: 'Hand-edited cloth: no longer parametric',
    loomSetup: 'loom setup',
    loomSetupHint: 'Authored as a loom setup',
    threading: 'threading',
    tieUp: 'tie-up',
    warpUp: 'warp up',
    gridLabel: 'Interlacement, {ends} ends by {picks} picks. Arrow keys move, space toggles.',
    announce: 'End {end}, pick {pick}: {state}',
    stateWarpUp: 'warp up',
    stateWeftUp: 'weft up',
  },

  structure: {
    title: 'Structure',
    repeatWidth: 'Repeat width',
    repeatHeight: 'Repeat height',
  },

  density: {
    title: 'Density',
    epi: 'Ends per inch',
    ppi: 'Picks per inch',
  },

  yarn: {
    title: 'Yarn',
    count: 'Count (Ne)',
    twist: 'Twist (tpi)',
    flatten: 'Flatten',
    sheen: 'Sheen',
    roughness: 'Roughness',
    colourRepeat: 'Colour repeat',
    warp: 'warp',
    weft: 'weft',
    textureAdd: 'Add texture…',
    textureChange: 'Change texture…',
    textureScale: 'Texture scale',
  },

  loom: {
    title: 'Loom',
    shafts: 'Shafts',
    treadles: 'Treadles',
    shaftsNeeded: 'Shafts needed',
    someUnused: '{count} (some unused)',
    threading: 'Threading',
    straightDraw: 'straight draw',
    pointedCustom: 'pointed / custom',
    type: 'Loom',
  },

  cloth: {
    title: 'Cloth',
    weight: 'Weight',
    gsm: 'gsm',
    coverFactor: 'Cover factor',
    crimp: 'Crimp (warp)',
    diameter: 'Yarn diameter',
    spacing: 'Warp spacing',
    packing: 'Packing',
  },

  weaving: {
    mode: 'Weaving mode',
    modeHint: 'Show the cloth being woven, pick by pick',
    play: 'Play',
    pause: 'Pause',
    previousPhase: 'Previous phase',
    nextPhase: 'Next phase',
    previousPick: 'Previous pick',
    nextPick: 'Next pick',
    restart: 'Back to the first pick',
    speed: 'speed',
    loop: 'loop',
    pick: 'Pick {number}',
    off: 'Turn on weaving mode to watch the cloth being made, one pick at a time.',
  },

  status: {
    weaveRepeat: 'weave repeat',
    fabricRepeat: 'fabric repeat',
    colourExtends: '(colour extends it)',
    shafts: 'shafts',
    maxFloat: 'max float',
    warp: 'warp',
    weft: 'weft',
    export: 'Export…',
  },

  export: {
    title: 'Export',
    what: 'What',
    oneRepeat: 'One repeat',
    oneRepeatHint: 'Exactly one fabric repeat — tiles seamlessly.',
    viewport: 'What I can see',
    viewportHint: 'Exactly the cloth currently on screen.',
    pieceOfCloth: 'A piece of cloth',
    pieceOfClothHint: 'A given size of fabric.',
    repeatsEachWay: 'Repeats each way',
    repeatsNote:
      'One repeat is only a few millimetres of cloth. Tiling a few keeps the export seamless but gives an image you can actually see.',
    width: 'Width (mm)',
    height: 'Height (mm)',
    format: 'Format',
    pngHint: 'Photoreal. Supports a transparent background.',
    jpegHint: 'Photoreal, smaller, no transparency.',
    svgHint: 'Vector and editable — but FLAT-shaded, not photoreal.',
    pdfHint: 'The cloth at true scale, plus a full spec sheet.',
    resolution: 'Resolution',
    dpiScreen: '96 dpi — screen',
    dpiDraft: '150 dpi — draft print',
    dpiPrint: '300 dpi — print',
    dpiFine: '600 dpi — fine print',
    transparent: 'Transparent background',
    tiles: ', rendered in {count} tiles',
    cancel: 'Cancel',
    run: 'Export',
    running: 'Exporting…',
  },

  crash: {
    title: 'Something broke.',
    body: 'Your work is not lost. It was autosaved to this browser, and you can download a copy right now before doing anything else.',
    download: 'Download my work',
    downloaded: 'Saved ✓',
    reload: 'Reload',
    details: 'What went wrong',
  },

  mobile: {
    fabric: 'Fabric',
    draft: 'Draft',
    weaves: 'Weaves',
    cloth: 'Cloth',
    weaveIt: 'Weave it',
    menu: 'Menu',
    repeat: 'repeat',
    fabricShort: 'fabric',
  },
} as const;

export type Catalogue = typeof en;
