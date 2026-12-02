import Phaser from 'phaser';

const palette: Record<string, number> = {
  k: 0x182348, b: 0x4d67c7, l: 0xb9ccff, w: 0xf3f6ff,
  a: 0xe59a51, y: 0xffdb87, g: 0x16705a, m: 0x70d7aa,
};

const icons = {
  idle: [
    '............', '............', '............', '.kk......kk.',
    '.klk....klk.', '.klkk..kllk.', '.kllkkkkllk.', '.kllllllllk.',
    '.kbbbbbbbbk.', '..kkkkkkkk..', '............', '............',
  ],
  working: [
    '..kkkkkkkk..', '..kyyyyyyk..', '...kwwwwk...', '...kayyak...',
    '....kaak....', '.....kk.....', '.....kk.....', '....kyyk....',
    '...kkyykk...', '...kyyyyk...', '..kaaaaaak..', '..kkkkkkkk..',
  ],
  ready: [
    '..kkkkkkk...', '..kwwwwwkk..', '..kwlwwwwk..', '..kwwwwwwk..',
    '..kwllllwk..', '..kwllllwk..', '..kwwgggggk.', '..kwgmmmwgk.',
    '..kwgwmwmgk.', '..kwgwwmmgk.', '..kkkgmmgk..', '.....kkkk...',
  ],
  sleep: [
    '............', '....kkkk....', '...kyyk.....', '..kyyk......',
    '..kyyk...k..', '..kyyykk.k..', '..kyyyyykk..', '...kyyyyk...',
    '....kkkk....', '............', '............', '............',
  ],
  design: [
    '............', '..kkkkkkkk..', '..kwwwwwwk..', '..kwwmwwwk..',
    '..kwwwwwwk..', '..kwwbbwwk..', '..kwbbbwwk..', '..kbbbbbwk..',
    '..kkkkkkkk..', '............', '............', '............',
  ],
  dev: [
    '............', '.kkkkkkkkkk.', '.kllllllllk.', '.klblbllblk.',
    '.klbbllbblk.', '.klblbllblk.', '.kllllllllk.', '.kkkkkkkkkk.',
    '.....kk.....', '...kkkkkk...', '............', '............',
  ],
  qa: [
    '............', '....kkkk....', '...kllllk...', '..klwwlllk..',
    '..klwwlllk..', '..kllllllk..', '...kllllk...', '....kkkkbk..',
    '.......kbbk.', '........kkk.', '............', '............',
  ],
  release: [
    '............', '....kkkk....', '...kbbbbk...', '..kkkkkkkk..',
    '..kyyyyyyk..', '.kkkkkkkkkk.', '.kllllllllk.', '.kllkkklllk.',
    '.kkkkkkkkkk.', '............', '............', '............',
  ],
  coffee: [
    '............', '....k..k....', '.....k..k...', '............',
    '..kkkkkkk...', '..kwwwwwkk..', '..kwawwwklk.', '..kwwwwwkk..',
    '...kwwwk....', '.kkkkkkkkkk.', '............', '............',
  ],
} as const;

export type DeskStatus = keyof typeof icons;

export function makeStatusTextures(scene: Phaser.Scene) {
  const graphics = scene.make.graphics({ x: 0, y: 0 }, false);
  for (const [status, pixels] of Object.entries(icons)) {
    pixels.forEach((row, y) => [...row].forEach((pixel, x) => {
      if (pixel !== '.') graphics.fillStyle(palette[pixel], 1).fillRect(x * 2, y * 2, 2, 2);
    }));
    graphics.generateTexture('status-' + status, 24, 24);
    scene.textures.get('status-' + status).setFilter(Phaser.Textures.FilterMode.NEAREST);
    graphics.clear();
  }
  graphics.destroy();
}

export function makeStatusBubble(scene: Phaser.Scene, x: number, y: number, width=70) {
  const outline = [
    [-31,-18], [31,-18], [31,-15], [35,-15], [35,14], [31,14], [31,18],
    [6,18], [6,22], [2,22], [2,26], [-7,18], [-31,18], [-31,14],
    [-35,14], [-35,-15], [-31,-15],
  ].map(([px,py]) => new Phaser.Geom.Point(px * width / 70,py));
  const shape = scene.add.graphics().fillStyle(0xf1f3ff,1).fillPoints(outline,true)
    .lineStyle(2,0x243766,1).strokePoints(outline,true);
  const icon = scene.add.image(0,-1,'status-idle');
  const number = scene.add.text(9,-1,'', {
    fontFamily: 'monospace', fontStyle: 'bold', fontSize: '17px', color: '#202e58',
  }).setOrigin(0,.5);
  return { bubble: scene.add.container(x,y,[shape,icon,number]).setDepth(4), icon, number };
}
