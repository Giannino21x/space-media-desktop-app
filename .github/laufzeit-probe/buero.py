# Office probe with the shipped Python (workflow laufzeit-probe): Excel with two sheets, Word form, PDF text and an
# image-only PDF, page images, HEIC support. python -I buero.py <work folder> <pdf tools folder>
import glob, os, pathlib, subprocess, sys
ziel = pathlib.Path(sys.argv[1]); pdf = sys.argv[2]
import openpyxl, pandas, docx, pypdf, pdfplumber, fitz, pypdfium2, pptx, matplotlib, pillow_heif
from reportlab.pdfgen import canvas
from PIL import Image
wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'Umsatz'; ws.append(['Jahr', 'Betrag']); ws.append([2025, 100]); ws.append([2025, 50])
wb.create_sheet('Jahreszahlen').append([2025, 160]); wb.save(ziel / 'u.xlsx')
df = pandas.read_excel(ziel / 'u.xlsx', sheet_name=None)
assert df['Umsatz']['Betrag'].sum() == 150
d = docx.Document(); t = d.add_table(rows=1, cols=2); t.cell(0, 0).text = 'Name'; d.save(ziel / 'f.docx')
d2 = docx.Document(ziel / 'f.docx'); d2.tables[0].cell(0, 1).text = 'Lea'; d2.save(ziel / 'f-aus.docx')
c = canvas.Canvas(str(ziel / 't.pdf')); c.drawString(72, 720, 'Total 6700'); c.save()
Image.new('RGB', (200, 100), 'white').save(ziel / 'b.pdf')
exe = lambda n: os.path.join(pdf, n + ('.exe' if os.name == 'nt' else ''))
text = subprocess.run([exe('pdftotext'), str(ziel / 't.pdf'), '-'], capture_output=True, text=True).stdout
bild = subprocess.run([exe('pdftotext'), str(ziel / 'b.pdf'), '-'], capture_output=True, text=True).stdout
assert 'Total 6700' in text, text
assert bild.strip() == '', bild
assert 'Total 6700' in pypdf.PdfReader(ziel / 't.pdf').pages[0].extract_text()
# page images: Poppler's pdftoppm writes PNG with -png; Xpdf's pdftoppm (Mac) writes PPM only, PNG comes from pdftopng
if os.path.exists(exe('pdftopng')):
    subprocess.run([exe('pdftoppm'), '-r', '40', str(ziel / 't.pdf'), str(ziel / 'ppm')], capture_output=True)
    subprocess.run([exe('pdftopng'), '-r', '40', str(ziel / 't.pdf'), str(ziel / 'seite')], capture_output=True)
    print('ppm', sorted(os.path.basename(p) for p in glob.glob(str(ziel / 'ppm*'))))
else:
    subprocess.run([exe('pdftoppm'), '-png', '-r', '40', str(ziel / 't.pdf'), str(ziel / 'seite')], capture_output=True)
png = sorted(os.path.basename(p) for p in glob.glob(str(ziel / 'seite*.png')))
print('png', png)
assert png
print('buero ok', sys.version.split()[0])
