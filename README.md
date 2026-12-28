# Small Photo

**[Use it: alithm.dev/small-photo](https://alithm.dev/small-photo)**

“File too large”? Pick the limit and your photos. You get copies that fit, without the hidden location, date and phone model. Your photos never leave your device.

<img src="docs/phone.png" width="300" alt="Small Photo on a phone: 6.3 MB became 199 KB, and the exact place was taken out">

## Why

Forms, email and job sites have size limits, and phone photos are far over them. The usual websites for this want you to upload your pictures first. A photo of your kid, your house or your ID shouldn’t have to go to a stranger’s server to get smaller.

## What it does

- Fits each photo under 100 KB to 5 MB, or your own number. It lowers the quality first and the size after that
- Shows you if an exact place was hidden in the photo, then leaves it out of the copy
- Handles many photos in one go, one after another, so a phone keeps up
- Works offline: save [index.html](index.html) and open it

## Good to know

- Copies are JPG. See-through backgrounds turn white, moving pictures become still ones
- iPhone HEIC photos open too. Where the browser can’t do it alone, the page on alithm.dev loads a reader for them, once: [libheif](https://github.com/strukturag/libheif), LGPL-3.0, from [Free PDF](https://github.com/alithmdev/free-pdf/tree/main/web/vendor/heif). A copy you saved doesn’t have it, and says so
- It can’t hide what is in the picture itself, like a street sign

## Work on it

```bash
npm test          # no packages to install
npm run build     # puts web/ and src/ into the one file index.html
```

## Ideas and mistakes

Found something it gets wrong? [Open an issue](https://github.com/alithmdev/small-photo/issues) with the example. Leave out names, numbers and anything private.

More free tools: [alithm.dev](https://alithm.dev). Designed by Ali Ibrahim, code written by AI coding agents, [MIT](LICENSE).
