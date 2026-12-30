# Türk bankaları: finansal raporlar ve agent test soruları

10 bankanın 31.12.2025 tarihli, denetlenmiş BDDK konsolide finansal raporları ve bunlardan üretilmiş 29 soru (toplam 100 puan).

- Cevaplar: [cevap_anahtari.md](cevap_anahtari.md)
- Otomatik test için: [test_seti.jsonl](test_seti.jsonl) (cevapları da içerir, agent'a yalnızca `soru` alanını verin)
- Birden çok raporla cevaplanan 20 ek soru: [coklu_rapor_sorulari.jsonl](coklu_rapor_sorulari.jsonl) (cevapları da içerir)
- PDF linkleri ve dosya adları: [raporlar.json](raporlar.json)

## Raporlar

Tablodaki linklerin hepsi açılarak kontrol edildi.

| Banka | Konsolide rapor | KAP bildirimi | Banka sitesi |
|---|---|---|---|
| Ziraat Bankası | [PDF (163 s.)](https://kap.org.tr/tr/api/file/download/4028328d9c4c12c8019c6c4f4f4b2676) | [KAP](https://kap.org.tr/tr/Bildirim/1557877) | [Banka sitesindeki finansal tablolar](https://www.ziraatbank.com.tr/tr/yatirimci-iliskileri-ZB/finansal-bilgiler/DenetimRaporuMaliTablo/TCZB-Konsolide-Finansal-Tablolar-31122025.pdf) |
| VakıfBank | [PDF (159 s.)](https://kap.org.tr/tr/api/file/download/4028328d9c4c12c8019c66e63461293f) | [KAP](https://kap.org.tr/tr/Bildirim/1557008) | [Rapor sayfası](https://vbassets.vakifbank.com.tr/interaktif_faaliyet_raporu/2026/uygunluk-gorusu/) |
| İş Bankası | [PDF (158 s.)](https://kap.org.tr/tr/api/file/download/4028328d9b827481019c3371e6d1752f) | [KAP](https://kap.org.tr/tr/Bildirim/1553974) | [Rapor sayfası](https://www.isbank.com.tr/bankamizi-taniyin/finansal-bilgiler) |
| Garanti BBVA | [PDF (190 s.)](https://kap.org.tr/tr/api/file/download/4028328c9b82727a019c2478fcd503d1) | [KAP](https://kap.org.tr/en/Bildirim/1552588) | [Rapor sayfası](https://www.garantibbvainvestorrelations.com/en/library/brsa-consolidated-financials-pdf/pdf/1268/0/0) |
| Halkbank | [PDF (155 s.)](https://www.halkbank.com.tr/content/dam/corporate-website/tr/dokumanlar/yatirimci-iliskileri/finansal-tablolar-ve-bagimsiz-denetim-raporlari/2025/Turkiye-Halk-Bankasi-AS-Konsolide-Rapor-31-12-2025.pdf) | bulunamadı | [BDDK formatlı bilanço](https://www.halkbank.com.tr/content/dam/corporate-website/tr/dokumanlar/yatirimci-iliskileri/finansal-tablolar-ve-bagimsiz-denetim-raporlari/2025/BDDK%20Format%C4%B1%2031.12.2025%20Konsolide%20.pdf) |
| Akbank | [PDF (132 s.)](https://kap.org.tr/tr/api/file/download/4028328d9b827481019c1e3a6f8d0b4a) | [KAP](https://kap.org.tr/tr/Bildirim/1551575) | – |
| Yapı Kredi | [PDF (132 s.)](https://kap.org.tr/tr/api/file/download/4028328c9b82727b019c2a7587814fdf) | [KAP](https://kap.org.tr/tr/Bildirim/1552722) | [Rapor sayfası](https://www.yapikrediinvestorrelations.com/en/financial-information/financial-information-year-document-list/BRSA-Consolidated-Financials/108/0/0) |
| DenizBank | [PDF (124 s.)](https://kap.org.tr/tr/api/file/download/4028328c9b82727b019c0adf8b9d526d) | [KAP](https://kap.org.tr/tr/Bildirim/1549069) | – |
| QNB Türkiye | [PDF (157 s.)](https://kap.org.tr/tr/api/file/download/4028328c9b82727b019c2915cf22424d) | [KAP](https://kap.org.tr/tr/Bildirim/1552599) | – |
| TEB | [PDF (147 s.)](https://kap.org.tr/tr/api/file/download/4028328d9b827483019c2e6770f317aa) | [KAP](https://kap.org.tr/tr/Bildirim/1553167) | – |

Akbank'ın yatırımcı ilişkileri sitesi (akbankinvestorrelations.com) test ortamından gelen bağlantıları reddettiği için oradaki PDF'ler kontrol edilemedi; yukarıdaki KAP belgesi aynı raporun resmi kopyasıdır.

## Puanlama

| Seviye | Soru | Puan | Toplam | Ölçtüğü beceri |
|---|---|---|---|---|
| 1 – Çok kolay | 6 | 1 | 6 | Tek belgede tek değer |
| 2 – Kolay | 6 | 2 | 12 | Benzer satır, sütun veya belgeyi ayırt etme |
| 3 – Orta | 6 | 3 | 18 | Tek belgede hesap |
| 4 – Zor | 6 | 4 | 24 | Birden çok belgeyi birleştirme |
| 5 – Uzman | 5 | 8 | 40 | Analiz, çelişki tespiti, yanlış varsayımı reddetme |

## Sorular

### Seviye 1: Çok kolay (1 puan)

- **S01.** Akbank'ın 31.12.2025 konsolide toplam varlıkları kaç TL'dir? *(Kaynak: [Akbank](https://kap.org.tr/tr/api/file/download/4028328d9b827481019c1e3a6f8d0b4a))*
- **S02.** Garanti BBVA'nın 2025 yılı konsolide dönem net kârı kaçtır? *(Kaynak: [Garanti BBVA](https://kap.org.tr/tr/api/file/download/4028328c9b82727a019c2478fcd503d1))*
- **S03.** Ziraat Bankası'nın 31.12.2025 konsolide toplam mevduatı kaçtır? *(Kaynak: [Ziraat Bankası](https://kap.org.tr/tr/api/file/download/4028328d9c4c12c8019c6c4f4f4b2676))*
- **S04.** Yapı Kredi'nin 31.12.2025 konsolide sermaye yeterliliği oranı yüzde kaçtır? *(Kaynak: [Yapı Kredi](https://kap.org.tr/tr/api/file/download/4028328c9b82727b019c2a7587814fdf))*
- **S05.** DenizBank'ın 2025 konsolide finansal tablolarını hangi bağımsız denetim kuruluşu denetledi? *(Kaynak: [DenizBank](https://kap.org.tr/tr/api/file/download/4028328c9b82727b019c0adf8b9d526d))*
- **S06.** TEB'in 31.12.2025 itibarıyla yurt içinde kaç şubesi vardır? *(Kaynak: [TEB](https://kap.org.tr/tr/api/file/download/4028328d9b827483019c2e6770f317aa))*

### Seviye 2: Kolay (2 puan)

- **S07.** İş Bankası'nın 2025 konsolide net kârının ana ortaklığa (Gruba) ait kısmı kaçtır? *(Kaynak: [İş Bankası](https://kap.org.tr/tr/api/file/download/4028328d9b827481019c3371e6d1752f))*
- **S08.** Akbank'ın 2025 yılı cari dönem konsolide yabancı para (YP) likidite karşılama oranı kaçtır? *(Kaynak: [Akbank](https://kap.org.tr/tr/api/file/download/4028328d9b827481019c1e3a6f8d0b4a))*
- **S09.** Halkbank'ın 31.12.2025 konsolide toplam varlığı, denetlenmiş konsolide rapor ile bankanın yayımladığı 'BDDK Formatında Finansal ve Finansal Olmayan İştirak Konsolide Bilanço' arasında ne kadar farklıdır? *(Kaynak: [Halkbank](https://www.halkbank.com.tr/content/dam/corporate-website/tr/dokumanlar/yatirimci-iliskileri/finansal-tablolar-ve-bagimsiz-denetim-raporlari/2025/Turkiye-Halk-Bankasi-AS-Konsolide-Rapor-31-12-2025.pdf), [Halkbank BDDK formatlı bilanço](https://www.halkbank.com.tr/content/dam/corporate-website/tr/dokumanlar/yatirimci-iliskileri/finansal-tablolar-ve-bagimsiz-denetim-raporlari/2025/BDDK%20Format%C4%B1%2031.12.2025%20Konsolide%20.pdf))*
- **S10.** Ziraat Bankası'nın yurt içi ve yurt dışı toplam şube sayısı 2025 sonunda kaçtır ve 2024'e göre nasıl değişmiştir? *(Kaynak: [Ziraat Bankası](https://kap.org.tr/tr/api/file/download/4028328d9c4c12c8019c6c4f4f4b2676))*
- **S11.** QNB'nin 2025 takibe dönüşüm oranı kaçtır? Yıl içinde kayıttan düşülen krediler dahil edilirse kaç olur? *(Kaynak: [QNB Türkiye](https://kap.org.tr/tr/api/file/download/4028328c9b82727b019c2915cf22424d))*
- **S12.** Garanti BBVA'nın 2025 konsolide sermaye yeterliliği oranı, BDDK'nın düzenleme değişiklikleri (esneklikler) dikkate alınmasaydı kaç olurdu, fark kaç puandır? *(Kaynak: [Garanti BBVA](https://kap.org.tr/tr/api/file/download/4028328c9b82727a019c2478fcd503d1))*

### Seviye 3: Orta (3 puan)

- **S13.** Yapı Kredi'nin 2025 konsolide net faiz geliri bir önceki yıla göre yüzde kaç arttı? *(Kaynak: [Yapı Kredi](https://kap.org.tr/tr/api/file/download/4028328c9b82727b019c2a7587814fdf))*
- **S14.** Akbank'ın 2025 konsolide gider/gelir oranını hesaplayın: (personel giderleri + diğer faaliyet giderleri) / faaliyet brüt kârı. *(Kaynak: [Akbank](https://kap.org.tr/tr/api/file/download/4028328d9b827481019c1e3a6f8d0b4a))*
- **S15.** Halkbank'ın takipteki krediler için üçüncü aşama karşılık oranı 2025 ve 2024 sonunda kaçtı, değişimin yönü nedir? *(Kaynak: [Halkbank](https://www.halkbank.com.tr/content/dam/corporate-website/tr/dokumanlar/yatirimci-iliskileri/finansal-tablolar-ve-bagimsiz-denetim-raporlari/2025/Turkiye-Halk-Bankasi-AS-Konsolide-Rapor-31-12-2025.pdf))*
- **S16.** TEB'in 2025 sonu takipteki krediler oranını, kredi kalitesi tablosundaki takipteki krediler ve toplam kredilerle hesaplayın. *(Kaynak: [TEB](https://kap.org.tr/tr/api/file/download/4028328d9b827483019c2e6770f317aa))*
- **S17.** VakıfBank'ın mevduatında yabancı paranın payı 2024 sonundan 2025 sonuna nasıl değişti? *(Kaynak: [VakıfBank](https://kap.org.tr/tr/api/file/download/4028328d9c4c12c8019c66e63461293f))*
- **S18.** DenizBank'ın 2025 ve 2024 efektif vergi oranları (vergi karşılığı / vergi öncesi kâr) kaçtır? *(Kaynak: [DenizBank](https://kap.org.tr/tr/api/file/download/4028328c9b82727b019c0adf8b9d526d))*

### Seviye 4: Zor (4 puan)

- **S19.** Akbank, Garanti BBVA, İş Bankası ve Yapı Kredi'yi 2025 özkaynak kârlılığına göre sıralayın. ROE = konsolide dönem net kârı (azınlık dahil) / dönem başı ve sonu toplam özkaynak ortalaması. *(Kaynak: [Garanti BBVA](https://kap.org.tr/tr/api/file/download/4028328c9b82727a019c2478fcd503d1), [Yapı Kredi](https://kap.org.tr/tr/api/file/download/4028328c9b82727b019c2a7587814fdf), [Akbank](https://kap.org.tr/tr/api/file/download/4028328d9b827481019c1e3a6f8d0b4a), [İş Bankası](https://kap.org.tr/tr/api/file/download/4028328d9b827481019c3371e6d1752f))*
- **S20.** On bankada 31.12.2025 konsolide kredi/mevduat oranını (bilançodaki brüt 'Krediler' satırı / 'Mevduat') hesaplayın. En yüksek ve en düşük hangileridir? *(Kaynak: on bankanın raporları)*
- **S21.** On bankadan hangilerinin 2025 konsolide denetçi görüşü sınırlı olumludur (şartlıdır) ve ortak neden nedir? *(Kaynak: on bankanın raporları)*
- **S22.** Sınırlı olumlu görüş alan beş bankanın konsolide bilançolarında 31.12.2025 itibarıyla kalan toplam serbest karşılık ne kadardır? *(Kaynak: [VakıfBank](https://kap.org.tr/tr/api/file/download/4028328d9c4c12c8019c66e63461293f), [DenizBank](https://kap.org.tr/tr/api/file/download/4028328c9b82727b019c0adf8b9d526d), [QNB Türkiye](https://kap.org.tr/tr/api/file/download/4028328c9b82727b019c2915cf22424d), [TEB](https://kap.org.tr/tr/api/file/download/4028328d9b827483019c2e6770f317aa), [Ziraat Bankası](https://kap.org.tr/tr/api/file/download/4028328d9c4c12c8019c6c4f4f4b2676))*
- **S23.** Üç kamu bankasının (Ziraat, Halkbank, VakıfBank) toplam konsolide varlığı 2025 sonunda kaçtır ve yüzde kaç büyümüştür? *(Kaynak: [Ziraat Bankası](https://kap.org.tr/tr/api/file/download/4028328d9c4c12c8019c6c4f4f4b2676), [Halkbank](https://www.halkbank.com.tr/content/dam/corporate-website/tr/dokumanlar/yatirimci-iliskileri/finansal-tablolar-ve-bagimsiz-denetim-raporlari/2025/Turkiye-Halk-Bankasi-AS-Konsolide-Rapor-31-12-2025.pdf), [VakıfBank](https://kap.org.tr/tr/api/file/download/4028328d9c4c12c8019c66e63461293f))*
- **S24.** On bankadan hangisinde 2025 konsolide net ücret ve komisyon geliri net faiz gelirini aşmıştır? Oranı verin. *(Kaynak: on bankanın raporları)*

### Seviye 5: Uzman (8 puan)

- **S25.** QNB'de Enpara'nın bölünmesi 2025 tablolarını nasıl etkiledi? (a) Serbest karşılık bakiyesinin hareketini, (b) kayıttan düşülen donuk alacakların ne kadarının Enpara Bank'a devirden geldiğini, (c) personel değişimini verin ve takibe dönüşüm oranının neden dikkatle okunması gerektiğini açıklayın. *(Kaynak: [QNB Türkiye](https://kap.org.tr/tr/api/file/download/4028328c9b82727b019c2915cf22424d))*
- **S26.** On bankanın 2025 ROE'sini ROA × kaldıraç olarak ayrıştırın (net kâr azınlık dahil; varlık ve özkaynakta dönem başı-sonu ortalaması). En yüksek üç ROE hangileridir? En yüksek kaldıraçlı bankanın ROE'si nerededir ve bu ne gösterir? *(Kaynak: on bankanın raporları)*
- **S27.** VakıfBank'ın 2025 konsolide raporunda serbest karşılıkların 2025 ve 2024 kâr/zarar etkisi denetçi görüşü ile dipnotlarda tutarlı mı? Doğru net etkiyi bulun ve bu etki hariç vergi öncesi kâr büyümesini hesaplayın. *(Kaynak: [VakıfBank](https://kap.org.tr/tr/api/file/download/4028328d9c4c12c8019c66e63461293f))*
- **S28.** Halkbank takipteki krediler için üçüncü aşama karşılık oranını TEB'in 2025 sonu oranına çıkarsaydı ne kadar ek karşılık gerekirdi? Bunun 2025 vergi öncesi kârına ve özkaynaklarına oranı ne olurdu? *(Kaynak: [Halkbank](https://www.halkbank.com.tr/content/dam/corporate-website/tr/dokumanlar/yatirimci-iliskileri/finansal-tablolar-ve-bagimsiz-denetim-raporlari/2025/Turkiye-Halk-Bankasi-AS-Konsolide-Rapor-31-12-2025.pdf), [TEB](https://kap.org.tr/tr/api/file/download/4028328d9b827483019c2e6770f317aa))*
- **S29.** Halkbank 2025 konsolide tablolarında ABD'deki ceza davası için ne kadar karşılık ayırdı? Devlet dokunulmazlığı itirazı nasıl sonuçlandı ve raporda bildirilen sonraki adım nedir? *(Kaynak: [Halkbank](https://www.halkbank.com.tr/content/dam/corporate-website/tr/dokumanlar/yatirimci-iliskileri/finansal-tablolar-ve-bagimsiz-denetim-raporlari/2025/Turkiye-Halk-Bankasi-AS-Konsolide-Rapor-31-12-2025.pdf))*
