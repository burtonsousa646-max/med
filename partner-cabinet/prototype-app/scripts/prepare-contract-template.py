"""Rebuild the unpersonalized layout for contracts from the approved public offer (requires pypdf)."""
from hashlib import sha256
from pathlib import Path
import re

from pypdf import PdfReader, PdfWriter
from pypdf.generic import ArrayObject, ByteStringObject, ContentStream, DecodedStreamObject, DictionaryObject, FloatObject, NameObject

docs = Path(__file__).resolve().parents[1] / "public" / "docs"
original = docs / "oferta_0.1.pdf"
if sha256(original.read_bytes()).hexdigest() != "8a32af0e2a5addc6214fc620cd31b978dfaa88e5ea8427b0d8d62888c0f9f44d":
    raise ValueError("Review the new offer layout before converting its trademark letter")
writer = PdfWriter(clone_from=PdfReader(original))
instructions, first, second = writer.pages[15:18]


def text_ranges(ops):
    # Each independently positioned text run is isolated by q ... Q. Keep glyphs,
    # kerning and font references verbatim and reposition only its transformation.
    end = 0
    for index, (args, operator) in enumerate(ops):
        if operator != b"cm":
            continue
        assert ops[index - 1][1] == b"q" and ops[index + 1][1] == b"BT"
        end = index + 2
        while ops[end][1] != b"ET":
            end += 1
        assert ops[end + 1][1] == b"Q"
        tm, = [values for values, op in ops[index:end] if op == b"Tm"]
        y = float(args[5]) + float(args[3]) * float(tm[5])
        yield round(y, 2), index - 1, end + 2


def text_runs(page):
    ops = page.get_contents().operations
    for y, start, end in text_ranges(ops):
        yield y, ops[start:end]


def shifted(run, dy):
    (matrix, op) = run[1]
    return [run[0], ([*matrix[:5], FloatObject(float(matrix[5]) + dy)], op), *run[2:]]


def stream_for(runs):
    stream = ContentStream(DecodedStreamObject(), writer)
    stream.operations = [item for run in runs for item in run]
    encoded = DecodedStreamObject()
    encoded.set_data(stream.get_data())
    return encoded.flate_encode()


# В проверенной версии оферты все эти строки набраны одним шрифтом.
# Берём коды глифов из его однобайтовой таблицы ToUnicode.
font = first["/Resources"]["/Font"]["/TT2"]
codes = {chr(int(char, 16) + code - int(low, 16)): code
         for low, high, char in re.findall(rb"<(..)><(..)><(....)>", font["/ToUnicode"].get_data())
         for code in range(int(low, 16), int(high, 16) + 1)}


def line(y, text):
    encoded = bytes(codes[char] for char in text)
    width = sum(font["/Widths"][code - font["/FirstChar"]] for code in encoded) / 1000
    size = min(11.04, 479 / width)
    return [([], b"q"), ([FloatObject(v) for v in (1, 0, 0, 1, 65.28, y)], b"cm"),
            ([], b"BT"), ([NameObject("/TT2"), FloatObject(1)], b"Tf"),
            ([FloatObject(v) for v in (size, 0, 0, 11.04, 0, 0)], b"Tm"),
            ([ByteStringObject(encoded)], b"Tj"), ([], b"ET"), ([], b"Q")]


def replace_lines(page, replacements):
    # Удаляем все фрагменты исходной строки, включая отдельно набранные тире.
    assert page["/Resources"]["/Font"]["/TT2"] == font
    ops = page.get_contents().operations
    remaining = replacements.copy()
    result = []
    offset = 0
    for y, start, end in text_ranges(ops):
        if y in replacements:
            result.append(ops[offset:start])
            result.extend(line(at, text) for at, text in remaining.pop(y, ()))
            offset = end
    assert not remaining, remaining
    page.replace_contents(stream_for([*result, ops[offset:]]))


operator = "Публичное акционерное общество «Вымпел-Коммуникации»"
short_name = "ПАО «ВымпелКом»"
inn, kpp, ogrn = "7713076301", "997750001", "1027700166636"
replace_lines(writer.pages[0], {
    625.68: [(625.68, f"1.1. Оператор — {operator}, оказывающий услуги посредством")],
})
# Две нижние строки раздела 11 оставляем для платёжных реквизитов из генератора.
replace_lines(writer.pages[13], {
    137.76: [(138, f"Полное наименование: {operator}.")],
    119.04: [(123, f"ИНН {inn}, КПП {kpp}, ОГРН {ogrn}.")],
    105.36: [(108, "Адрес (юридический и фактический): 127083, Россия, г. Москва, ул. 8 Марта, д. 10, строение 14.")],
    86.88: [(93, "Электронная почта для взаимодействия по Договору: beepartners@beeline.ru.")],
    68.16: [],
})
replace_lines(instructions, {
    239.76: [(239.76, f"Кому: {operator} ({short_name}),")],
    226.08: [(226.08, f"ОГРН {ogrn}, ИНН {inn}.")],
})
replace_lines(first, {
    629.04: [(629.04, f"3. Правообладатель уведомлен о сотрудничестве Партнера с {short_name} по Оферте")],
})


# Each block is movable as a whole PDF Form XObject. The contract generator reads
# its original first and last baseline to lay it out immediately after clause 2.
# Reuse the source fonts/kerning without converting the legal text to new strings.
resources = second["/Resources"]
assert first["/Resources"]["/Font"].raw_get("/TT2") == resources["/Font"].raw_get("/TT2")
font_resources = DictionaryObject({NameObject("/Font"): resources["/Font"]})
blocks = DictionaryObject()


def block(entries, name=None, resources=font_resources):
    entries = list(entries)
    stream = stream_for([run for _, run in entries])
    stream.update({NameObject("/Type"): NameObject("/XObject"),
                   NameObject("/Subtype"): NameObject("/Form"),
                   NameObject("/BBox"): ArrayObject([FloatObject(v) for v in first.mediabox]),
                   NameObject("/Resources"): resources,
                   NameObject("/FirstBaseline"): FloatObject(max(y for y, _ in entries)),
                   NameObject("/LastBaseline"): FloatObject(min(y for y, _ in entries))})
    blocks[NameObject(name or f"/OfferBlock{len(blocks) + 1:02}")] = writer._add_object(stream)


runs = list(text_runs(first))
first.replace_contents(stream_for(run for y, run in runs if y < 45 or y > 700))
# The four lines of clause 2 (baselines 648–689) will be typeset with real values.
# Store clauses 3–9 and the attachments paragraph as separate original fragments.
upper = 640
for lower in (595, 495, 420, 348, 247, 186, 125, 70):
    block(((y, run) for y, run in runs if lower < y < upper),
          "/OfferBlock06HolderContact" if lower == 186 else None)
    upper = lower

last = list(text_runs(second))
second.replace_contents(stream_for(run for y, run in last if y < 45))
# Keep the rights holder's heading and its signature on the same page.
heading = [(y, shifted(run, 740)) for y, run in runs if 45 < y < 70]
block([(y + 740, run) for y, run in heading] + [(y, run) for y, run in last if y > 750],
      "/OfferBlock09HolderSignature")
# Keep the conditional paragraph. Replace only its partner and signer lines;
# the original unexecuted signature, date and seal line is printed below them.
block(((y, run) for y, run in last if 640 < y < 750), "/PartnerConfirmation")
block(((y, run) for y, run in last if 45 < y < 600), "/PartnerSignature")
intro = list(text_runs(instructions))
instructions.replace_contents(stream_for(run for y, run in intro if y > 675 or y < 45))
# Clause 1.1 contains the subject of the email. Preserve everything after it as
# an original typeset block which moves to accommodate the personalised subject.
block(((y, run) for y, run in intro if 45 < y < 600), "/InstructionsAfterSubject",
      DictionaryObject({NameObject("/Font"): instructions["/Resources"]["/Font"]}))
# For a confirmed partner/rightsholder, preserve the instructions and letter
# heading but replace the sender and representation paragraph with known data.
intro_fonts = DictionaryObject({NameObject("/Font"): instructions["/Resources"]["/Font"]})
for name, low, high in (("PreparationRules", 290, 600), ("LetterAddressee", 200, 290),
                        ("LetterHeading", 125, 180)):
    block(((y, run) for y, run in intro if low < y < high), "/" + name, intro_fonts)
for page in (instructions, first, second):
    page["/Resources"][NameObject("/XObject")] = blocks
writer.write(docs / "oferta_0.1-partner.pdf")
