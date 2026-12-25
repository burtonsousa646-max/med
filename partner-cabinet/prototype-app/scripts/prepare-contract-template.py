"""Подготовить публичный PDF и шаблон V.4 из согласованного DOCX вне Git."""

from hashlib import sha256
from pathlib import Path
from subprocess import run
from sys import argv
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

from lxml import etree as xml
from pypdf import PdfReader, PdfWriter

source = Path(argv[1])
if sha256(source.read_bytes()).hexdigest() != 'b7652bfb8b0a0c691d72e8f49bff214a32d463614de4d68c3bc267859e7843c7':
    raise ValueError('Изменился исходник. Проверьте поля и границы страниц перед заменой V.4.')
docs = Path(__file__).resolve().parents[1] / 'public' / 'docs'
title = 'Приглашение делать Оферты V.4'


def prepare(path, partner):
    with ZipFile(source) as src, ZipFile(path, 'w', ZIP_DEFLATED) as out:
        root = xml.fromstring(src.read('word/document.xml'))
        w = '{' + root.nsmap['w'] + '}'
        paragraphs = root.find(w + 'body').findall('.//' + w + 'p')
        if len(paragraphs) != 310:
            raise ValueError('Проверьте структуру документа.')

        def clear(i, height=None):
            p = paragraphs[i]
            for child in list(p):
                if child.tag != w + 'pPr':
                    p.remove(child)
            if height:
                xml.SubElement(p.find(w + 'pPr'), w + 'spacing', {
                    w + 'lineRule': 'exact', w + 'line': str(height * 20), w + 'before': '0', w + 'after': '0',
                })

        # Образец ответа исполнителя отделён от оферты заказчика.
        label = xml.SubElement(paragraphs[303], w + 'r')
        xml.SubElement(xml.SubElement(label, w + 'rPr'), w + 'b')
        xml.SubElement(label, w + 't').text = 'ОБРАЗЕЦ АКЦЕПТА'

        if partner:
            # В форме акта оставляем место для представителей и расшифровок подписей.
            clear(172, 208)
            paragraphs[173].getparent().remove(paragraphs[173])
            clear(186, 36)
            for i in [188, 189, 191]:
                clear(i)
            # Убираем подсказку и строки, которые заполнит генератор. Текст оферты продолжается на стр. 17.
            for i in [268, *range(275, 292)]:
                paragraphs[i].getparent().remove(paragraphs[i])
            xml.SubElement(paragraphs[292].find(w + 'pPr'), w + 'pageBreakBefore')
        for mark in paragraphs[292].findall('.//' + w + 'highlight'):
            mark.getparent().remove(mark)
        for name in src.namelist():
            out.writestr(name, xml.tostring(root, encoding='UTF-8', xml_declaration=True, standalone=True)
                         if name == 'word/document.xml' else src.read(name))


def convert(folder):
    files = [folder / 'invitation-v4.docx', folder / 'invitation-v4-partner.docx']
    for i, path in enumerate(files):
        prepare(path, bool(i))
    run(['soffice', '-env:UserInstallation=' + (folder / 'profile').as_uri(),
         '--headless', '--convert-to', 'pdf', '--outdir', folder, *files], check=True)

    for path in files:
        reader = PdfReader(path.with_suffix('.pdf'))
        if len(reader.pages) != 17:
            raise ValueError('Проверьте шрифты и разбиение V.4 на страницы.')
        for index, phrase, y in [(9, 'От Заказчика', 215 if path == files[1] else 334),
                                 (15, 'Настоящим Заказчик:', 422 if path == files[1] else 409)]:
            positions = []
            reader.pages[index].extract_text(visitor_text=lambda t, m, tm, font, size:
                                             positions.append(tm[5]) if phrase in t else None)
            if len(positions) != 1 or abs(positions[0] - y) > 2:
                raise ValueError(f'Изменились координаты полей V.4. {path.name} {index+1} {positions}')
        if 'ОБРАЗЕЦ АКЦЕПТА' not in reader.pages[16].extract_text():
            raise ValueError('Нет отметки образца акцепта.')
        # Переносим страницы и ссылки, без авторов, свойств Word и истории редактирования.
        writer = PdfWriter()
        writer.append(reader, import_outline=False)
        writer.add_metadata({'/Title': title})
        writer.write(folder / (path.stem + '.clean.pdf'))
    for path in files:
        (docs / path.with_suffix('.pdf').name).write_bytes((folder / (path.stem + '.clean.pdf')).read_bytes())


with TemporaryDirectory() as directory:
    convert(Path(directory))
