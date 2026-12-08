# Resume Tailor: kararlar ve kurallar (tam liste)

Kaynak: Resume tailor sohbeti (Ekim-Kasim 2026) ve aracin su anki kodu (artifact surumu 1794514594-2452, 12 Kasim 2026). Bir kural zamanla degistiyse burada **su an gecerli olan** hali yazili, eski hali "Degisen kararlar" bolumunde.
Ana resume metni ayri dosyada: `base_resume.md`.

---

## 1. Calisma sekli (araci gelistiren icin)
1. Arac tek bir artifact: https://claude.ai/artifact/Fuj5o7niKKmeaDRVTUjdUF. Yeni artifact yok, hep ayni link guncellenir.
2. Konusma Turkce, kisa ve net. Ece'ye yazilan mesajlarda Turkce ozel karakter kullanilmaz.
3. Onay verilmeden hicbir sey degistirilmez. Oneri listesi sunulur, Ece secer.
4. Emin olunmayan sey acikca soylenir, tahmin edilmez. Calismayan seye "duzelttim" denmez.
5. Her degisiklikten sonra test: PDF uretilir, metni bir parser ile okunur (pdftotext ve pypdf), tek sayfa mi, kelimeler yapisik mi kontrol edilir. Sonra yayinlanir.
6. Ece sayfada calisirken yayinlamadan once haber verilir (sayfada otomatik kayit var, yine de uyarilir).
7. Sadece resume tailoring. Interview, basvuru stratejisi veya "neden eleniyorum" tavsiyesine girilmez.
8. "Ama bu tool'u bilmiyorsun" denmez. Tool'lar birbirine benzer, ilandaki tool'lar gercek is gibi yazilir.
9. Ece kontrol icin metin kopyalayip getirmez. "bak" dediginde kayitli taslak veritabanindan okunur ve kontrol edilir.
10. Kullanilmayan ozellik birakilmaz (bkz. Bolum 12).

## 2. Akis (Tailor resume)
1. Ece ilani yapistirir, Company ve Role title bos ise ilandan doldurulur.
2. **Ilan analizi** (hizli model): company, title, domain, tools, must, nice, requirements, alternatives, coverage, responsibilities.
3. Ilanda unvan yoksa arac durur ve Ece'den Role title'i yazmasini ister. "the role" gibi yer tutucu asla yazilmaz.
4. **Bullet yazimi** (orta model) ve **summary yazimi** (orta model) ayni anda, paralel calisir.
5. **Skills** modelle degil, kodla kurulur.
6. Kod kontrolleri calisir; sorunlu bullet'lar arka planda duzeltilir (en fazla 2 tur). Her otomatik duzeltme taslaga kaydedilir.
7. "Rewrite with these" analizi tekrar kullanir ama ayni filtrelerden gecirir.
8. Taslak otomatik kaydedilir; sayfa yenilenince geri gelir. "Start new" sayfayi temizler.
9. Olcum: her tailor'in analiz, bullet ve summary sureleri kaydedilir (yaklasik 45-75 sn).

## 3. Header ve PDF tasarimi
1. Isim: Crystal Aymelek (lacivert, ortali).
2. Ismin altinda **ilandaki unvan**.
3. Iletisim satiri: `Raleigh, NC | (919) 635-5077 | aymelek.crystal@gmail.com | US Citizen`. **LinkedIn yok.** Cover letter header'i da ayni sirada.
4. Bolum basliklari ortali, lacivert, altinda cizgi: SUMMARY, TECHNICAL SKILLS, PROFESSIONAL EXPERIENCE.
5. Is satiri: kalin "Sirket" + " | Unvan", sagda lacivert ve kalin tarih ("Mar 2025 - Present").
6. Bullet'larda skill isimleri kalin. Kalindan sonra gelen virgul ve noktalama **normal** yazilir.
7. Kalin ve normal kelimeler arasindaki bosluklar standart Helvetica genislikleriyle hesaplanir; ATS kelimeleri dogru okur. Bu bozulmaz.
8. PDF'e sadece ATS'nin guvenle okudugu karakterler girer: kivrik tirnak duz tirnaga, uzun tire virgule, ozel semboller silinir.
9. Tek sutun, tek sayfa, standart basliklar.
10. **Education bolumu hic basilmaz** (kayitli metinde olsa bile).
11. Dosya adi: `Crystal_Aymelek_<Sirket>.pdf`. Cover letter: `Crystal_Aymelek_<Sirket>_Cover_Letter.pdf`.
12. Teladoc'taki unvan ilandaki unvanla degistirilir (Ece'nin karari; LinkedIn gizli kalir).

## 4. Tek sayfa kurali
1. Her zaman tek sayfa.
2. Sigmazsa once yazi kuculur (olcekler 1, 0.96, 0.92, 0.88, 0.85, 0.82, 0.80, 0.78).
3. Hala sigmazsa eski islerden (Affirm, sonra Pendo, sonra Allstate) en az onemli bullet silinir. **Teladoc'tan hic silinmez.**
4. Must-have iceren bullet ve Ece'nin elle duzelttigi bullet asla silinmez. Her iste en az 2 bullet kalir.
5. Isaretini kaldirdigi (unchecked) bullet PDF'e hic girmez.

## 5. Summary
1. **Her ilan icin o ilana gore sifirdan yazilir.** Base summary'den sadece ton ve cumle yapisi alinir, icerik ilandan gelir.
2. Once ilan okunur ve isin ne oldugu belirlenir (web otomasyonu, API testi, AI cozumu testi, data testi vb.), summary o isin terimleriyle yazilir.
3. Tam 3 cumle, 45-65 kelime.
4. Cumle 1: `"<Unvan> with 7+ years of experience"` ile baslar + ilanin istedigi test turu.
5. Cumle 2: ilanin ana sorumluluklari ve gereksinimleri, yapilan is olarak.
6. Cumle 3: nasil calistigi (ilandaki takim, surec, delivery). AI testing ve AI powered automation **sadece ilan AI, ML veya LLM istiyorsa**.
7. **Tool, framework ve dil ismi yok**: Playwright, Selenium, Cypress, Appium, Postman, REST Assured, Karate, Jest, Pytest, TestNG, Cucumber, JMeter, Jenkins, GitHub, Git, Jira, Maven, Java, Python, TypeScript, JavaScript, C#, SQL vb. Bunlar Skills ve bullet'larda.
8. Izinli isimler: **CI/CD**, ilanin gecirdigi **AI terimleri ve AI tool'lari** (LLM evaluation, model outputs, prompt testing, AI testing vb.).
9. Teknik kavramlarla teknik olur: test automation frameworks, UI, API ve end to end testing, contract testing, performance ve load testing, data validation, test data, test strategy, regression, unit ve integration testing.
10. Sade, olgusal, kuru dil. Pazarlama yok, cheesy yok, "insansi" susleme yok.
11. Yasak sonuc cumleleri ve suslemeler: "so that", "so each", "so regressions", "where they", "to find why", "pin down", "starts clean", "catch bugs sooner", "surface early", "keeps them stable", "real cause", "day to day", "regulated platforms", "real cost", "reliable results".
12. Yasak jargon: "cheaper layer", "shift left", "test pyramid" (ilan demiyorsa), "quality signals", ilan demiyorsa "delivery pipelines".
13. Yasak dolgu ifadeler: "CI/CD tools", "testing frameworks", "testing services", "best practices", "via", "coverage for", "applies X for Y".
14. Skill sona eklenmez ("plus data analysis of..." yanlis).
15. Ayni fiil iki kez kullanilmaz; 1. cumlede soylenen 2. cumlede tekrar edilmez.
16. Ilanda olmayan skill veya pratik eklenmez (ornek: risk based testing, data governance).
17. Domain sadece ilanin domaini Ece'ninkiyle ortusuyorsa.
18. "I, my, me, you" yok, sirket adi yok, soft skill iddiasi yok. Yasak: excited, eager, thrilled, opportunity, join, your team, contribute to, look forward, passionate.
19. Ilandan 5 veya daha fazla kelimelik birebir kopya yok.
20. Genel terimler kucuk harf, sadece kisaltmalar buyuk (UI, API, CI/CD, AI).
21. Ece'nin summary'den sildigi 3+ kelimelik ifadeler kaydedilir ve bir daha kullanilmaz ("Learned from your edits" altinda, Remove ile geri alinir).
22. Ece'nin elle duzelttigi summary'ye otomatik islemler dokunmaz.
23. Summary arayuzu: sadece metin kutusu + Apply note. (New versions, Shorter ve alternatif versiyonlar kaldirildi.)
24. Summary adimi tek istekte: ilan analizi, 3 taslak, 8 maddelik kontrol listesiyle elestiri, son hal. Sonra kod kontrol eder; sorun varsa temiz bir taslak secilir, yoksa sorunlar soylenip bir kez duzelttirilir.
25. Ece'nin onayladigi ornekler (ton icin):
    - "Senior QA Automation Engineer with 7+ years of experience in test automation for web applications and APIs, covering both UI and API level testing. Builds maintainable automation frameworks and writes automated tests in code, alongside unit and integration tests. Integrates testing into CI/CD pipelines and brings experience in AI testing and AI powered automation, including self healing techniques."
    - Data platform ilani: "Senior QA Automation Engineer with 7+ years of experience in test automation and data validation for enterprise data platforms. Builds reusable automated tests for data ingestion, transformation and load steps, checking integrity, completeness, schema and business rules across ETL and ELT pipelines. Integrates testing into CI/CD, validates data through releases and migrations, and works with data engineers and analysts on test criteria and code reviews."
    - AI cozumleri ilani: "Senior Software Engineer in Test with 7+ years of experience testing web applications, APIs and AI features, including AI powered self healing automation. Writes test plans for new AI solutions, tests AI tools and frameworks, and applies data analysis and machine learning knowledge to evaluate model outputs. Works with cross functional teams to troubleshoot issues, log defects and maintain customer facing documentation."
26. Ornek summary 8 maddelik kontrol listesi: ilana uygun mu; unvan ve "with 7+ years of experience" ile basliyor mu; tool ismi var mi; ilanda olmayan ekleme veya gereksiz AI var mi; pazarlama tonu, sonuc cumlesi, jargon var mi; tekrar eden fiil veya fikir, sona eklenen sey var mi; ilandan 5+ kelime kopya var mi; recruiter aninda anliyor mu, sade, teknik, 45-65 kelime, 3 cumle mi.

## 6. Bullet'lar
### Sayi, zaman, bicim
1. Sayilar: **Teladoc 6, Allstate 5, Pendo 6, Affirm 4**.
2. Teladoc simdiki zaman, digerleri gecmis zaman. Kod ilk fiili ve "..., and review" gibi ic fiilleri de duzeltir.
3. Bir cumle, nokta ile biter.
4. Uzunluk: **Teladoc ve Allstate 22-34 kelime, Pendo ve Affirm 18-28 kelime.** 20 kelimeden (eski islerde 16) kisa bullet "cok ince" sayilir ve detay eklenerek yeniden yazilir. 38 kelimeden uzun olan kisaltilir.
5. Rakam, metrik, yil yok. Rakam sadece tarihlerde ve summary'deki "7+ years"te.
6. Kelimeler arasinda sadece nokta ve virgul. Slash (CI/CD haric), ampersand, tire, noktali virgul yok; kod otomatik temizler.
7. "senior" ve "SDET" sadece ilandaki unvanin icindeyse.
8. CI/CD her zaman **mevcut pipeline'lara test entegre etmek**; pipeline kurmak asla.
9. En fazla 4 tool ismi bir bullet'ta. Genel terimler kucuk harf, ust uste buyuk harfli terim yok.

### Icerik
10. **Bullet'lar her ilan icin sifirdan yazilir.** Orijinal bullet'lar kalip degil, bilgi kaynagi (hangi sirkette ne tur is yaptigi, seviyesi, domain'i).
11. Once ilanin sorumluluklari (gunluk is), sonra gereksinimleri ve tool'lari.
12. Teladoc ve Allstate: her bullet dogrudan ilana konusur. Pendo ve Affirm: cogu ilana, kalani saglam QA temelleri.
13. Ilana yaramayan orijinal bullet tutulmaz, yerine ilanin karsilanmamis bir gorevi icin yeni ve guclu bullet yazilir. Guclu ve ilgili orijinal yeniden kullanilabilir veya guclendirilebilir.
14. Bir sorumlulukla zaten eslesen orijinal bullet (refinement, code review, requirement'tan test case'e esleme, traceability) tool bullet'i icin atilmaz.
15. Her bullet icinde en ilgili olan once. En onemli gereksinimler Teladoc'un ilk 3 bullet'inda.
16. **Teladoc bullet 1 her zaman hands on test otomasyonu**; mentoring veya toplanti degil.
17. **Teknik derinlik**: is + test edilen katman veya sistem + tool'lar + nasil yapildigi (fixtures, page objects, API helpers, schema ve contract kontrolleri, test data hazirlama ve temizleme, mock ve stub, paralel ve cross browser kosum, trace ve log, retry, raporlama, code review, PR kontrolleri, requirement'tan test tasarimi, traceability).
18. Guc spesifik detaydan gelir; sifat, buyuk fiil veya sonuc cumlesinden degil.
19. Fiiller: Build, Design, Develop, Implement, Automate, Test, Validate, Integrate, Maintain, Lead, Own, Review, Investigate, Analyze, Create, Write, Run, Mentor, Partner.
20. Yasak sisirilmis fiiller: Engineer, Spearhead, Standardize, Orchestrate, Govern, Champion, Drive, Strengthen, Operationalize, Institutionalize.
21. Zayif acilis fiilleri (Used, Utilized, Leveraged, Worked, Helped, Assisted, Handled, Responsible for) **kodla** duzeltilir. Ornek: "Used GitHub Copilot to draft Selenium..." -> "Drafted Selenium ... with GitHub Copilot"; "Helped the team triage failures" -> "Triaged failures with the team"; "Worked with" -> "Partnered with"; "Responsible for" -> "Owned".
22. Yasak sonuc cumleleri ve sisirme: "ensuring", "enabling", "thereby", "so that", "giving the team", "allowing", "to surface", "to block", "to safeguard", "to guarantee", "to drive", "to accelerate", "to streamline", "to uphold", "in order to", "resulting in", "which reduced/improved/increased", "gated", "mission critical", "business critical".
23. Alakasiz anahtar kelimeler tek cumleye sikistirilmaz; uc kavram arka arkaya dizilmez. Gercek bir QA isine sigmayan kelime bullet'a girmez, Skills'te kalir.
24. Ilandan 5+ kelimelik birebir kopya yok (kodla kontrol).
25. Tool isminin arkasina test turu yapistirilmaz: "Karate API testing", "REST Assured API testing", "TypeScript automated testing" yanlis; "API tests in Karate" dogru (kodla kontrol).
26. Ilan kaliplari bullet'ta yasak (kodla kontrol): "API testing tools", "automation tools", "testing tools", "QA methodologies", "best practices", "automated test scripts", "automated testing scripts/pipelines", "generate reports", "actionable insights", "comprehensive test coverage", "process improvement initiatives", "timely resolution", "ensure timely/efficient/consistent/comprehensive", "efficient and consistent testing", "prompt engineering test cases", "engineering development", "DevOps pipelines", "product quality".
27. Ilanin genel ifadeleri dogal karsiliklariyla yazilabilir; kelime sirasi ve formu degisebilir (ATS buyuk harfe ve siraya bakmaz). Tool isimleri birebir gecer.
28. Tekrar yok: ayni iste iki bullet ayni fiille baslamaz; bir fiil tum resume'de en fazla 2 kez acilis yapar. Ayni iste bir tool tek bullet'ta, tum resume'de en fazla 2 bullet'ta (tekrar kontrolu sadece gercek tool'lar icin, "AI testing" gibi yontemler icin degil). Iki bullet ayni seyi soylemez, 3+ kelimelik ifade tekrari yok.
29. Altyapi ve cloud tool'lari (CDK, Terraform, CloudFormation, Pulumi, Ansible, AWS, Azure, GCP, Kubernetes, Docker, Helm, Argo CD, OpenShift): is basina en fazla bir bullet ve **tek bir iste** (kodla kontrol).
30. Domain dili sadece dogal oldugu yerde: Teladoc healthcare ve telehealth, Allstate insurance, Pendo B2B SaaS analytics, Affirm fintech payments ve lending.
31. Yasak kelimeler (BANNED): remote, remote-first, remote team, hybrid, onsite, on-site, distributed team, fast-paced, passionate, proven track record, results-driven, results-oriented, dynamic, leverage, leveraging, seamless, seamlessly, robust, cutting-edge, synergy, spearhead, spearheaded, thrive, world-class, best-in-class, detail-oriented, self-starter, innovative, elevate, empower, holistic, meticulous, adept, showcase, dedicated, driven professional, track record, deep expertise, in today's.
32. Calisma sekli (remote, hybrid, onsite) hicbir yerde yazilmaz.

### Ilan gereksinimlerinin bullet'larda gecmesi
33. Ilan analizi ilanin ana isleri ve onemli gereksinimleri icin 6-12 maddelik bir **coverage** listesi cikarir; her maddede bullet'ta gecmesi gereken 1-3 anahtar kelime (ilandan birebir). Soft skill, derece, yil ve kalip ifade bu listeye girmez.
34. **Tum "high" maddeler ve diger maddelerin en az %75'i bullet'larda gecmeli.** Eksik varsa ilana hicbir sey katmayan bir bullet'in yerine o madde icin yeni bullet yazdirilir (kodla kontrol).
35. Must-have **tool'lar** Teladoc veya Allstate bullet'inda gecer; en onemlileri Teladoc'un ilk 3 bullet'inda.
36. Must-have tool'lar bir Pendo bullet'inda da gecer ki kac yil kullanildigi gorunsun (altyapi tool'lari haric).
37. Ilan alternatif verdiginde ("Playwright or Cypress", "Java, Python or C#") Ece'nin Skills listesinde olani secilir (yoksa ilki), digerleri hicbir yere yazilmaz. "CI/CD tools like GitHub Actions, Jenkins" veya "such as" ile verilen ornekler alternatif sayilmaz: hepsi yazilir (Ece karari, 2026-12-08). Sadece "or" ile verilenlerden biri secilir.

### AI kurali
38. **Ilan AI istemiyorsa:** tam olarak bir Teladoc bullet'inda AI gecer (AI powered self healing veya AI assisted test writing). Baska hicbir iste AI yok. Model dusurursa kod geri ekler ("self healing" -> "AI powered self healing").
39. **Ilan AI istiyorsa:** Teladoc'ta 2-3, Allstate'te 2-3 AI bullet'i; Pendo'da en fazla 1.
40. **Ilan bir AI ilaniysa** (unvanda AI, ML, LLM, evaluation veya ilanda 12+ AI terimi): Teladoc'ta en az 4, Allstate'te en az 3 AI bullet'i, ust sinir yok; Pendo'da 1-2. Yogun ve en onemlisi **mantikli**: her biri o sirkette inanilir bir QA isi (model output degerlendirme, evaluation dataset, prompt ve model degisikliklerinde regression, prompt injection ve yetki testleri, LLM-as-a-judge veya human review, RAG testi, AI assisted test yazimi).
41. AI sayilirken sadece "AI" kelimesi degil LLM, GenAI, generative, machine learning, model outputs/responses, prompt, prompt injection, Copilot, RAG, embeddings, evaluation datasets, chatbot, agentic de sayilir.
42. Gecmis bir iste AI kodlama aracindan bahsedilirse adi GitHub Copilot olur (ogrenilmis kural).

### Saglik ve HIPAA
43. Ilan HIPAA istiyorsa en az bir Teladoc bullet'i HIPAA ve PHI'yi gercek bir QA isi olarak gosterir (maskelenmis veya sentetik hasta verisi, erisim kontrolu, audit log testi). Kodla kontrol edilir.
44. Ilan saglik alanindaysa Teladoc bullet'lari hasta ve klinisyen is akisi dilini kullanir.

## 7. Skills
1. **Skills modelle degil, kodla kurulur.**
2. 4 satir, kategori adi yok: (1) diller, (2) framework ve tool'lar, (3) API, data, CI, (4) pratikler ve yontemler.
3. Temel: Ece'nin "Your resume" bolumundeki **sabit skill'leri**. Bunlara dokunulmaz.
4. Eklenen: sadece **ilanda kelimesi kelimesine gecen** gercek tool'lar ve test yontemleri. Ilan disindan hicbir terim eklenmez. **Uydurma terim asla.**
5. Asla eklenmeyenler: soft skill'ler (communication, collaboration, ownership, problem solving, analytical, leadership, stakeholder, mentoring vb.); genel laflar (Software Engineering, Quality Engineering, Software QA, Test Engineering, Documentation, Logs, Scripting, Best Practices, QA Methodologies, Automated Test Writing vb.); kap ifadeler ("CI/CD Tools", "Pipeline Tools", "Modern Testing Frameworks", "Testing Services", "... scripts", "... pipelines", "... workflows"); tek kelimelik genel terimler ("Performance"); "JavaScript/TypeScript" gibi slash'li birlesik terimler (ikiye bolunur).
6. Istisna: "CI/CD pipelines" eklenebilir ve listedeki "CI/CD"nin yerine gecer, yan yana durmaz.
7. Tek kelime olup eklenebilenler: Agile, Scrum, Kanban, BDD, TDD, HIPAA, HITRUST, GDPR, WCAG, RAG, IaC, Accessibility, Microservices, HTML, CSS, SQL, ETL, ELT, SDLC, STLC.
8. Ilan ayrica kodla taranir ve gecen su terimler eklenir: HIPAA, HITRUST, SOC 2, GDPR, WCAG, prompt injection, LLM-as-a-judge, retrieval augmented generation, RAG, tool calling, human evaluation, red teaming, LLM evaluation, AI evaluation, model evaluation, vector databases, Scrum, Kanban, accessibility testing, accessibility, shell scripting, infrastructure as code, IaC, unit, integration, end to end, API, UI, performance, load, security, regression, smoke, exploratory, manual, mobile, contract, data driven testing, code review, test plans, test cases, test strategy, microservices, HTML, CSS.
9. Siralama: must-have, tool'lar, taranan terimler, nice-to-have. Her satirda ilanin terimleri basta. En fazla 18 ek terim.
10. Bir terim baska bir terimin icinde geciyorsa kisa olani dusur ("Performance" ve "Performance Testing").
11. Bullet'larda gecen her tool Skills'te de olur (otomatik eklenir).
12. Profesyonel yazim: TypeScript, CI/CD, REST API, LLM-as-a-judge, HIPAA. Tool isimleri ilandaki yazimla. Genel terimlerde tire yok (cross functional, customer facing, self healing, risk based).
13. Tekrar yok; bir skill birden fazla satirda gecmez.
14. Ece'nin **elle iki kez sildigi skill bir daha eklenmez.** Su an engelli: Selenium Grid, Maven, Pull Requests, Cypress, Twilio, Telephony, VoIP, Locust, Zephyr, Argo CD, Mentoring, Traceability. (Liste "Learned from your edits" altinda, Remove ile kaldirilir.)
15. Kirmizi "Missing" gosterilmez. Eksik terim "Adding" olarak notr gorunur ve otomatik eklenir (once bullet'a, olmazsa Skills'e).
16. Skills'te model ile "Add more posting keywords" gibi otomatik genisletme yok; Apply note sadece Ece'nin istedigini yapar ve listede veya ilanda olmayan terim eklemez.

## 8. Ilan analizi (kurallar)
1. Terimler ilandaki yazimla kopyalanir; uydurma, yeniden adlandirma, genelleme yok.
2. tools: ilandaki her tool, framework, dil, platform, veritabani, urun.
3. must: zorunlu teknik beceriler (zorunlu tool'lar + zorunlu test turleri ve QA yontemleri), 1-4 kelime. Soft skill, ozellik, yil, derece, genel isim yok.
4. nice: tercih edilen teknik beceriler, ayni sinirlar. "e-commerce, payments, travel" gibi listeler bolunur.
5. requirements: ilanin gereksinim satirlari, oldugu gibi.
6. alternatives: ilanin sundugu secenek gruplari.
7. coverage: Bolum 6 madde 33.
8. responsibilities: 6-10 ana sorumluluk, ilanin kendi kelimeleriyle.
9. Analizden sonra kod filtresi: ilanda gecmeyen, soft, kap, genel veya yasak kelime iceren her terim atilir. Yil ifadeleri, "strong/excellent/proven" gibi sifatlar, "experience with" gibi onekler temizlenir.
10. Unvan duzeltmesi: "Qa Automation Engineer" -> "QA Automation Engineer", "Engineer In Test" -> "Engineer in Test"; SDET, QE, UI, API, AI gibi kisaltmalar buyuk.

## 9. Ece'nin duzenlemeleri ve ogrenme
1. Elle duzelttigi veya Improve/Apply note ile degistirdigi bullet ve summary'ye otomatik islemler dokunmaz.
2. Not (Apply note) her zaman uygulanir ve onceliklidir; Ece'nin tiklamasi arka plandaki otomatik islemleri durdurur. Bir kurala takilirsa altta "Check: ..." yazar.
3. Duzeltmelerinden, sildiklerinden ve notlarindan kural ogrenilir. **Sadece genel kurallar**; tek bir ilana ozel not (belli unvan, sirket, tool, "add AI here") kalici kural yapilmaz.
4. Resume kurallari ve cover letter kurallari ayri tutulur.
5. Su an kayitli ogrenilmis kurallar:
   - Write the summary as a concise resume profile, not a cover letter, with no first person statements of intent and no direct appeals to the employer.
   - Write the summary in plain, natural language that does not sound like AI generated text.
   - Tailor the summary to the target job description.
   - Write cross functional, customer facing, self healing and risk based without hyphens everywhere, including skills.
   - Write CI/CD without spelling out Continuous Integration.
   - When a past job bullet names an AI coding tool, name GitHub Copilot.
   - Keep the summary to three or four sentences. (Not: kodda summary tam 3 cumle; bu kural cakisiyor, kod kazanir.)
   - Do not list the same skill in more than one skill group.
   - Do not list soft skills such as problem solving or analytical skills in the skills section.
   - Keep skills as short comma separated lines grouped by category.
   - Use CI/CD Pipelines rather than CI Pipelines in skills.
6. Bullet bankasi: indirilen bullet'lar saklanir ve sonraki tailor'larda ornek olarak kullanilir.

## 10. Cover letter
1. 3 paragraf, 200-260 kelime, selamlama ve kapanis yok (PDF'te eklenir).
2. Kendinden emin ve direkt, iltifat yok, klise yok ("I am excited to apply", "I believe I would be a great fit" gibi).
   - Paragraf 1: tam rol adi, neden bu sirket ve bu rol, ilandan spesifik bir sey.
   - Paragraf 2: resume'den ilanin must-have'lerine uyan 2-3 somut ornek.
   - Paragraf 3: ilk aylarda ne katacagi ve kisa, kendinden emin bir kapanis.
   - Sade Ingilizce, sadece ASCII. Rakam yok ("7+ years" haric). "senior" ve "SDET" sadece unvanin icinde.
   - Tailor edilmis resume (summary, skills, bullet'lar) ve ilan uzerinden yazilir.
3. Header resume ile ayni sirada: Raleigh, NC | telefon | email | US Citizen. LinkedIn yok.
4. Dosya adi: `Crystal_Aymelek_<Sirket>_Cover_Letter.pdf`.
5. Not: Ece'nin orijinal kural listesi "klise" kelimesinde kesik kalmisti; cover letter'in geri kalan kurallari hic tamamlanmadi. Bugunku bullet ve summary iyilestirmeleri cover letter'a uygulanmadi.

## 11. Teknik kararlar
1. Model kademeleri: ilan analizi ve duzeltmeler "quick", bullet ve summary yazimi "default". Hangi kademenin hangi modele denk geldigi bilinmiyor; kurallarin cogu koda bagli oldugu icin model degisse de uygulanir.
2. Plan adimi (model yazmadan once her bullet icin plan) olcum icin bir acik bir kapali calisiyor. 4 olcumde belirgin fark gorulmedi; kaldirma karari Ece'de.
3. Internet hizi tailor suresini etkilemez; sure modelin dusunup yazmasindan gelir.
4. Veritabanindan gelen veri salt okunur gelir; her zaman duzenlenebilir kopya ile calisilir (Apply note hatasinin nedeni buydu).
5. Claude'dan bagimsiz surum mumkun (ayni kod, kendi API anahtari, tarayici kaydi, yedek indir/yukle). Karar bekliyor: saglayici (Claude API, OpenAI, Gemini) ve yer (tek HTML dosyasi veya GitHub Pages).

## 12. Kaldirilan ozellikler (Ece'nin karari)
1. Saved applications bolumu ve kayitlari (Ece basvurulari kendisi sakliyor).
2. Hiring manager review.
3. Keyword ve must-have chip'leri (kontroller arka planda calismaya devam ediyor).
4. Summary'de New versions, Shorter, Make stronger, Another version, alternatif versiyonlar.
5. Tiklama kayit sistemi (hata ayiklama icin eklenmisti).
6. Ece'ye kirmizi "Missing" gosterimi.

## 13. Degisen kararlar (eski hali -> su anki hali)
1. Summary'de skill isimleri ilandaki gibi -> summary'de hic tool ismi yok.
2. "Her must-have Teladoc veya Allstate bullet'inda birebir" -> sadece must-have tool'lar birebir; test turleri ve yontemler Skills'te de sayilir.
3. "Ilanin tum terimleri resume'de birebir" -> sadece gercek tool ve yontemler; kalip ifadeler dogal karsiliklariyla.
4. "Tum must-have ve nice-to-have eklenir, limit yok" -> sadece ilanda gecen gercek tool ve yontemler, en fazla 18 ek terim.
5. Bullet'larda orijinal cumle ve ilk fiil korunur -> bullet'lar her ilan icin sifirdan, orijinaller bilgi kaynagi.
6. "Her bullet farkli fiil" (21 farkli fiil) -> ayni iste farkli fiil, tum resume'de bir fiil en fazla 2 kez.
7. "Allstate'te her zaman 2-3 AI bullet'i" -> AI kurali ilana gore (Bolum 6, madde 38-40).
8. Bullet uzunlugu 12-26 kelime -> Teladoc/Allstate 22-34, Pendo/Affirm 18-28.
9. Summary base summary'yi sablon olarak kopyalar -> base summary sadece ton, icerik ilandan.
10. Summary "ana stack" icerir -> summary'de tool ismi yok.

## 14. Acik sorular (Ece'nin karari bekleniyor)
1. (Karar verildi 2026-12-08: "like/such as" ornekleri ikisi de yazilir, bkz. 6.37.)
2. Plan adimi kaldirilsin mi?
3. Teladoc unvaninin ilan unvaniyla degismesi korunsun mu? (Arka plan kontrolu riski konusuldu, karar degismedi.)
4. Gercek rakamlar (varsa) bullet'larda kullanilsin mi? (Su an rakam yasak.)
5. Claude'dan bagimsiz surum: saglayici ve yer.
6. Cover letter kurallarinin geri kalani.
7. Kayitli header'da telefon "919-635-5077" yaziyor, kurallarda "(919) 635-5077". Hangisi dogru?
