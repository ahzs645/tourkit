# Vendored Document Kit

TourKit builds with this pinned browser distribution. Normal builds and exports use the checked-in runtime and fonts. The [provenance](provenance.json) records the Document Kit revision and SHA-256 for each file. The copy includes the HTML, Markdown, Word, PowerPoint and Word-to-PDF entry points.

To refresh the distribution, check out the desired [Document Kit revision](https://github.com/ahzs645/document-kit) and run `npm ci` there. From TourKit, run `node tooling/refresh-document-kit.mjs /path/to/document-kit` to build and snapshot that revision. Keep the compatible `docx`, `fast-xml-parser`, `fflate`, and `pptxgenjs` versions in TourKit’s package lock.

The bundled Roboto faces are the regular, medium, italic and medium italic files from `pdfmake@0.3.14`. The font bytes carry the [SIL Open Font License](fonts/LICENSE-OFL-Roboto.txt). TourKit uses the medium faces for the bold slots to preserve the previous PDF typography.
