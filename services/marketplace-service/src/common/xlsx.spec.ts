import { unzip } from '../../test/xlsx-helper';
import { buildXlsx, vnCell } from './xlsx';

describe('ghi file Excel', () => {
  const columns = [
    { header: 'Tên', width: 30 },
    { header: 'Giá', width: 12 },
  ];

  it('đủ các file của một .xlsx, tiếng Việt và số đúng', () => {
    const files = unzip(buildXlsx('Sản phẩm', columns, [['Điện thoại', 1_250_000]]));
    expect(Object.keys(files)).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
    ]);
    const sheet = files['xl/worksheets/sheet1.xml']!;
    expect(sheet).toContain('<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">Tên</t>');
    expect(sheet).toContain('Điện thoại');
    expect(sheet).toContain('<c r="B2" s="2"><v>1250000</v></c>');
    expect(files['xl/workbook.xml']).toContain('name="Sản phẩm"');
  });

  it('thoát ký tự XML, bỏ ký tự điều khiển, "=" là chữ chứ không phải công thức, ô trống bỏ qua', () => {
    const sheet = unzip(
      buildXlsx('A', columns, [
        ['=HYPERLINK("http://x")&<b>\u0007', null],
        ['', undefined],
      ]),
    )['xl/worksheets/sheet1.xml']!;
    expect(sheet).toContain('=HYPERLINK(&quot;http://x&quot;)&amp;&lt;b&gt;</t>');
    expect(sheet).not.toContain('<f>');
    expect(sheet).not.toContain('\u0007');
    expect(sheet).toContain('<row r="3"></row>');
  });

  it('tên trang bỏ ký tự Excel không nhận, cột thứ 27 là AA', () => {
    const many = Array.from({ length: 27 }, (_, i) => ({ header: `C${i}`, width: 5 }));
    const files = unzip(buildXlsx('a/b[c]:d' + 'x'.repeat(40), many, []));
    expect(/sheet name="([^"]+)"/.exec(files['xl/workbook.xml']!)![1]).toHaveLength(31);
    expect(files['xl/worksheets/sheet1.xml']).toContain('r="AA1"');
  });

  it('giờ Việt Nam', () => {
    expect(vnCell(new Date('2026-12-01T18:30:00Z'))).toBe('02/12/2026 01:30');
    expect(vnCell(null)).toBeNull();
  });
});
