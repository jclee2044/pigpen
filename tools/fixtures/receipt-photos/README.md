# Real receipt regression photographs

For optional local regression runs, use the eight photographs listed in `selection.json` from [ExpressExpense SRD](https://expressexpense.com/blog/free-receipt-images-ocr-machine-learning-dataset/), provided under the MIT license with required attribution to ExpressExpense.com. The [research dataset record](https://zenodo.org/records/13688441) describes them as hand-photographed restaurant receipts. Original image bytes and SHA-256 values are recorded in `selection.json`. Use only the listed public dataset examples. Keep the photographs local because real receipts can contain identifying information. The test suite skips the photograph-specific cases when the files are absent.

Selected for actual curls, creases, wrinkles, shadows and difficult framing. They are development regressions, not an independent accuracy benchmark. Visible printed amounts were read manually; they do not establish subsequent paid tips. No generated distortions were added. Browser tests exercise the camera and real local OCR; isolation tests assert that document content is preserved.

The optional `tips/longboards.jpg` fixture is a crop of ExpressExpense.com SRD photo 1027. The printed charge is $41.31, the handwritten gratuity is $3.00 and the handwritten total is $44.31. The browser regression scans this crop and saves a purchase in its disposable database.

## MIT License

Copyright ExpressExpense.com

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
