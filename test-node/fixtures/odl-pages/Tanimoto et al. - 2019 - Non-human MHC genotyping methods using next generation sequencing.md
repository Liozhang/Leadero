Major Histocompatibility Complex 2019; 26 (2): 115–123

総 説

# ヒト以外の動物種を対象とした NGS による MHC タイピング法

谷本 幸介1)，成瀬 妙子2)，木村 彰方2)

- 1) 東京医科歯科大学 難治疾患研究所 ゲノム解析室
- 2) 東京医科歯科大学 難治疾患研究所 分子病態分野


次世代シークエンサー（NGS）によるヒト以外の動物種の MHC タイピングでは，動物種によってはハプロタイプごと に MHC 遺伝子の数が異なり，さらにヒトほどリファレンス情報が充実していないことから，HLA タイピング法とは異 なる独自の手法が必要であり，これまでに様々な手法が報告されている。本稿では，代表的なヒト以外の動物種の MHC タイピング法について，シークエンスデータの解析方法を中心にその概略を紹介することにより技術の変遷をた どり，最後に今後の展望について触れたい。

キーワード：次世代シークエンサー（NGS），MHC タイピング，バイオインフォマティクス

1．はじめに

次世代シークエンサー（NGS）の普及は遺伝子解析の 手法に大きな変化をもたらした。NGS を利用した解析 の中でも，全エクソンシークエンスや RNA-seq，ChIPseq はすでに一般的な解析手法として様々な研究分野に 広く普及しており，その解析方法も標準的なものが存在 している。一方，NGS による MHC タイピングの手法は まだ発展途上であり，現在も更なる効率化，高精度化を 目指して様々な手法の開発が続いている。MHC 遺伝子 はアレル間の配列類似性が高いため，タイピングには高 精度なシークエンスが必要となる。それに加えて phase ambiguity の問題も存在する。しかし，NGS で得られる 個々の配列は，キャピラリーシークエンスに比べ短いも のが多く，精度も高くない。これらの特徴が NGS によ る MHC タイピングを困難にしていると考えられる。さ らにヒト以外の MHC タイピングでは，ヒトほどリファ レンス情報が充実していないことに加え，動物種によっ てはハプロタイプごとに MHC 遺伝子の数が異なるた め 1)，HLA タイピング法として開発された手法をそのま

ま適用できない場合がある。そのため，HLA とは異な るタイピング法の開発が必要であり，NGS の登場以来 様々な手法が報告されてきた。本稿では，ヒト以外の動 物種の NGS による MHC タイピング法について紹介す るが，いずれの手法も多様性の高い領域の PCR 産物を シークエンスする点は共通しているため，得られたシー クエンスデータからいかに精度よくシークエンスエラー を除いて真の配列を得るかにタイピング法開発の主力が 注がれている。そのため，本稿では代表的な手法のデー タ解析に焦点をあててその概略を紹介することで，NGS を用いた MHC タイピング技術の変遷をたどり，最後に 今後の展望について触れたい。

2．用語の説明

ヒト以外の MHC タイピング法にはスタンダードと なっているものが存在していないこともあり，用語が統 一されておらず，同じ用語でも文献ごとに異なる意味で 使用されているものが散見される。そのため，本稿で用 いる用語の定義を図 1 にまとめた。リードは NGS によ り産出される個々の配列，バリアントは産出されたリー

受付日：2019 年 3 月 27 日，受理日：2019 年 7 月 2 日 代表者連絡先：谷本 幸介 〒 113-8510 東京都文京区湯島 1-5-45 東京医科歯科大学 難治疾患研究所 ゲノム解析室 TEL: 03-5803-4960 E-mail: ktani.nri@mri.tmd.ac.jp

MHC 2019; 26 (2) ヒト以外の動物種を対象とした NGS による MHC タイピング法

図 1 本稿で用いる用語の定義 本稿では引用文献において主流と考えられる定義を採用しているため，一部文献では異なる意味で使用されているので注意されたい。

ドに存在する配列のバリエーションを意味する。本稿で 紹介する多くの手法では，まず得られたリードをもとに バリアントを特定し，各バリアントのリード数をカウン トしている。バリアントを取得するためによく使用され るソフトウェアとして，jMHC2) や MUSCLE3) がある。 クラスターとは，類似した配列を一定の基準に従って分 類した集合を指す。カバレッジは同じ領域が何回読まれ たか（何リード存在するか）を表す指標である。例えば ある領域の配列が 10 リード読まれた場合，その領域の カバレッジは 10× と表現する。アーチファクトはシー クエンスや解析時のエラーによって生じる偽の配列のこ とを指す。PCR キメラは，PCR 反応時の鋳型乗り換え により生じる，複数の鋳型 DNA の融合配列を持つ PCR 産物である。本稿で使用する用語は，引用文献中では異 なる意味で使われている場合があるため，引用文献に当 たる際は注意されたい。

3．各 MHC タイピング法の解析方法

（1）ヒト以外の動物種の MHC タイピング法の特徴

ヒト以外の動物種の NGS による MHC タイピングの 報告例を表 1 に記載した。これらの MHC タイピング法

に特徴的な点として，多くの場合で，解析する領域が多 型の集中する 200–300 塩基程度に限局されることが挙げ られる。これは各動物種のリファレンスゲノムがヒトほ ど充実していないことが関係していると思われる。また， ハプロタイプごとに MHC 遺伝子の数が異なる動物種が 確認されているため，いずれの手法も遺伝子数の多様性 に対応した検出法となっていることも特徴である。NGS プラットフォームに付属するマッピングソフトウェアを 使用して精度良くタイピングすることも可能 4) である が，本稿ではヒト以外の MHC タイピングのために開発 された特徴的な 6 手法を選び，その解析アルゴリズムの 概略を紹介する（図 2）。各手法とも NGS で産出される データにはシークエンスエラーを含んだリードが一定数 含まれていることを前提としており，データ解析によっ ていかにしてアーチファクトを排除するかに注力してい る。

### （2）Allele validation threshold method（AVT）

本 法 は，Galan ら の 手 法 5) を ベ ー ス に ZagalskaNeubauer らが改良した手法 6) である。NGS のシークエ ンスエラーは低頻度でランダムに生じるという考え方に 基づき，独立した 2 回の PCR 産物をシークエンスし，

ヒト以外の動物種を対象とした NGS による MHC タイピング法 MHC 2019; 26 (2)

|文献|6|7|8|10|12|13|4|11|16| |17|18|
|---|---|---|---|---|---|---|---|---|---|---|---|---|
|ターゲットサイズ|188 bp|212–221 bp|276 bp|228 bp|252 bp|209 bp|514 or 517 bp|171 bp|213 bp|131 bp| |235–254 bp|
|ターゲット領域|MHC class IIβ|MHC class I|MHC class II DRB<br><br>MHC class II DQB|MHC class II DRB|MHC class IIβ|MHC class IIβ|MHC class I|MHC class II DRB|MHC class IIβ|MHC class II| |MHC class I|
|サンプル数|237|1532|665|40|151|159|127|319|92|13|12|24|
|シークエンス<br><br>プラットフォーム|454|454|454|454|454|illumina|454|454<br><br>Ion Torrent|454|Ion Torrent|illumina|illumina|
|材料|DNA|DNA|DNA|DNA|DNA|DNA|RNA|DNA|DNA|RNA|RNA|DNA|
|手法|（ ）Allele validation threshold method AVT|（ ）Allele validation threshold method AVT|（ ）Allele validation threshold method AVT|（ ）Replicated amplicon method RA|（ ）Hierarchical clustering method HC|（ ）Degree of change method DOC|既知アレルの検出 GS Reference Mapper<br><br>新規アレルの検出 Sequencher|（ ）を改良Replicated amplicon method RA|（ ）Adjustable clustering method AC| |RNA-seq|（ ）Allele validation threshold method AVT<br><br>（ ）Replicated amplicon method RA<br><br>（ ）Degree of change method DOC<br><br>（ ）Adjustable clustering method AC|
|生物種|シロエリヒタキ<br><br>colared flycatcher<br><br>（ ）Ficedula albicollis|シジュウカラ<br><br>great tit<br><br>（ ）Parus major|ハイイロネズミキツネザル<br><br>grey mouse lemur<br><br>（ ）Microcebus murinus|パリドアトランティックフォレスト<br><br>ラット<br><br>Pallid Atlantic Forest Rat<br><br>（ ）Delomys sublineatu|レイクホワイトフィッシュ<br><br>lake whitefish<br><br>（ ）Coregonus clupeaformis|グッピー<br><br>guppy<br><br>（ ）Poecilia reticulata|カニクイザル<br><br>cynomolgus macaque<br><br>（ ）Macaca fascicularis|ワオキツネザル<br><br>ring-tailed lemurs<br><br>（ ）Lemur catta|イトヨ *<br><br>Stickeback<br><br>（ ）Gasterosteus aculeatus|グッピー *<br><br>Guppy<br><br>（ ）Poecilia reticulata|ウシ<br><br>cow<br><br>（ ）Bos taurus|スゲヨシキリ<br><br>sedge warbler<br><br>（ ）Acrocephalus schoenobaenus|
|発表年|2010|2012|2012|2013|2013|2014|2015|2016|2016| |2016|2017|
|著者|Zagalska-Neubauer et al.|Sepil et al.|Huchard et al.|Sommer et al.|Pavey et al.|Lighten et al.|Shiina et al.|Grogan et al.|Sebastian et al.| |Demasius et al.|Biedrzycka et al.|


フォーム サンプル数 ターゲット領域 ターゲットサイズ 文献

Demasius umina 12 17

16

Biedrzyck umina 24 MHC class I 235–254 bp 18

454 151 MHC class IIβ 252 bp 12Pavey et

Lighten e 159 MHC class IIβ 209 bp 13umina

Sommer 454 40 MHC class II DRB 228 bp 10

Torrent 319 MHC class II DRB 171 bp 11

Shiina et 454 127 MHC class I 514 or 517 bp 4

MHC class II DQB 276 bp 8

Zagalska- 454 237 MHC class IIβ 188 bp 6

Sepil et a 454 1532 MHC class I 212–221 bp 7

Sebastian 454 92 MHC class IIβ 213 bp

Torrent 13 MHC class II 131 bp

Huchard 454 665 MHC class II DRB

表 ヒト以外の動物種についての を用いた タイピングの報告例1 NGS MHC

エンス

Grogan e 454

既報論文のデータを使用*

