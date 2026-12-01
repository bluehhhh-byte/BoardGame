# Modern Art painting generator

현재 게임에서 쓰는 이미지는 생성형 이미지로 교체됨.

Run `node tools/modern-art-paintings/paint.mjs` from the repository root. It uses seeded random brushwork and the installed Chrome canvas encoder to recreate the same 15 480×600 JPEGs without external image or font dependencies. Each stroke has a soft shadow edge and a narrow upper highlight; layered dabs create canvas grain and raised paint texture. Each of the three variants also changes its artist's composition and scene elements, not only its random seed.

- `lite`: gestural black ink on pale plaster with one vermilion mark, framed in silver.
- `yoko`: cobalt and teal impasto sea with simple white-capped silhouettes and warm accents, framed in cream.
- `christin`: pink sky, layered green hills, small trees, flowers, children, and cattle, framed in carved gold.
- `karl`: a smoky one-point-perspective sunset street with tiny silhouettes and pink/white rays, in a dark bronze frame.
- `krypto`: turquoise sea and rock pillars with bright pink and red contour lines, in a teal-toned frame.

Three variants per painter are selected by card ID modulo three. All scenes are original procedural compositions; no reference photograph is copied.
