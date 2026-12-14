// Render the first pages of a PDF to JPEGs for the brief screen.
// Usage: pdfpages <in.pdf> <outdir> <maxPages> <widthPx>
// Prints the document's page count, then one written file per line.
import AppKit
import Foundation
import PDFKit

let a = CommandLine.arguments
guard a.count >= 5, let doc = PDFDocument(url: URL(fileURLWithPath: a[1])) else {
    FileHandle.standardError.write("cannot open PDF\n".data(using: .utf8)!)
    exit(1)
}
let outdir = a[2]
let maxPages = Int(a[3]) ?? 15
let width = CGFloat(Double(a[4]) ?? 2000)
print(doc.pageCount)
for i in 0..<min(doc.pageCount, maxPages) {
    guard let page = doc.page(at: i) else { continue }
    var b = page.bounds(for: .cropBox).size
    if page.rotation % 180 != 0 { b = CGSize(width: b.height, height: b.width) }
    let scale = width / b.width
    let size = CGSize(width: (b.width * scale).rounded(), height: (b.height * scale).rounded())
    guard let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size.width), pixelsHigh: Int(size.height),
                                     bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                     colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0),
          let ctx = NSGraphicsContext(bitmapImageRep: rep) else { continue }
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = ctx
    let cg = ctx.cgContext
    cg.setFillColor(NSColor.white.cgColor)
    cg.fill(CGRect(origin: .zero, size: size))
    cg.scaleBy(x: scale, y: scale)
    page.draw(with: .cropBox, to: cg)
    NSGraphicsContext.restoreGraphicsState()
    let out = "\(outdir)/p\(i + 1).jpg"
    if let data = rep.representation(using: .jpeg, properties: [.compressionFactor: 0.85]) {
        try? data.write(to: URL(fileURLWithPath: out))
        print(out)
    }
}
