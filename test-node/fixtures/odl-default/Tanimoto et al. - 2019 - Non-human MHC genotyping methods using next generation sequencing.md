Major Histocompatibility Complex 2019; 26 (2): 115–123

総 説

## ヒト以外の動物種を対象とした NGS による MHC タイピング法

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

図 1 本稿で用いる用語の定義 本稿では引用文献において主流と考えられる定義を採用しているため，一部文献では異なる意味で使用されているので注意されたい。

ドに存在する配列のバリエーションを意味する。本稿で 紹介する多くの手法では，まず得られたリードをもとに バリアントを特定し，各バリアントのリード数をカウン トしている。バリアントを取得するためによく使用され るソフトウェアとして，jMHC2) や MUSCLE3) がある。 クラスターとは，類似した配列を一定の基準に従って分 類した集合を指す。カバレッジは同じ領域が何回読まれ たか（何リード存在するか）を表す指標である。例えば ある領域の配列が 10 リード読まれた場合，その領域の カバレッジは 10× と表現する。アーチファクトはシー クエンスや解析時のエラーによって生じる偽の配列のこ とを指す。PCR キメラは，PCR 反応時の鋳型乗り換え により生じる，複数の鋳型 DNA の融合配列を持つ PCR 産物である。本稿で使用する用語は，引用文献中では異 なる意味で使われている場合があるため，引用文献に当 たる際は注意されたい。

3．各 MHC タイピング法の解析方法

（1）ヒト以外の動物種の MHC タイピング法の特徴

ヒト以外の動物種の NGS による MHC タイピングの 報告例を表 1 に記載した。これらの MHC タイピング法

に特徴的な点として，多くの場合で，解析する領域が多 型の集中する 200–300 塩基程度に限局されることが挙げ られる。これは各動物種のリファレンスゲノムがヒトほ ど充実していないことが関係していると思われる。また， ハプロタイプごとに MHC 遺伝子の数が異なる動物種が 確認されているため，いずれの手法も遺伝子数の多様性 に対応した検出法となっていることも特徴である。NGS プラットフォームに付属するマッピングソフトウェアを 使用して精度良くタイピングすることも可能 4) である が，本稿ではヒト以外の MHC タイピングのために開発 された特徴的な 6 手法を選び，その解析アルゴリズムの 概略を紹介する（図 2）。各手法とも NGS で産出される データにはシークエンスエラーを含んだリードが一定数 含まれていることを前提としており，データ解析によっ ていかにしてアーチファクトを排除するかに注力してい る。

#### （2）Allele validation threshold method（AVT）

本 法 は，Galan ら の 手 法 5) を ベ ー ス に ZagalskaNeubauer らが改良した手法 6) である。NGS のシークエ ンスエラーは低頻度でランダムに生じるという考え方に 基づき，独立した 2 回の PCR 産物をシークエンスし，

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

| | |
|---|---|
| | |
| | |


図 2 ヒト以外の MHC タイピング用に開発された手法の解析アルゴリズムの概略 ヒト以外の MHC タイピングを目的として開発された手法のうち，代表的な 6 手法の解析アルゴリズムの概略を示す。いずれの手法も 既存の NGS 用ソフトウェアを活用しながら，そこに独自の処理を追加することでアーチファクトを除いている。

両方で一定数以上のリード数が得られたバリアントを真 の配列であると判断する。Galan らが提唱した確率モデ ルでは，得られたバリアントの確からしさは，（1）バリ アントの特定に必要な最低リード数，（2）産出された全 リード数，（3）検出されたバリアント数，の 3 つの因子 により決定されるが，1 つのバリアントについて 3 リー ド得られればアーチファクトである確率は非常に低い

（p<10−8）と主張している（2-PCRs-3-copies-in-each criterion）。そのため，Zagalska-Neubauerらも同様に2回のシー

クエンスで 3 リード以上得られたバリアントを候補とし ている。本手法を利用した他の報告でも，この確率モデ ルを元に必要なリード数を決定している（例えば，Sepil らは 2 リード 7)，Huchard らは 18 リード 8)）。上記基準 を満たすバリアントを取得した後，各バリアントのリー ド数 maximum per amplicon frequency（MPAF）を算出す る。各バリアントはそれ自体より MPAF の大きいバリ アントと比較し，より頻度の高いバリアント由来のアー チファクトや PCR キメラと考えられるものを除き，残っ

たものを検出されたバリアントとする。この手法に対し て Lighten らは，NGS のシークエンスエラーは実際には ランダムでなくエラーを生じやすい配列が存在する点， 研究者ごとにバリアントの確からしさの基準となる p 値 を恣意的に変更して用いている点を批判している 9)。

- （3）Replicated amplicon method（RA） 本法は 2013 年に Sommer らによって報告された手

法 10) で，2 回の独立した PCR 産物をシークエンスし，3 ステップの処理により候補アレルである“putative allele”，アーチファクトと考えられる“putative artefact”，

候補アレルともアーチファクトとも断定できない“unclassifiable variant”の 3 つに分類する。最初のステップ では，得られたリードからバリアントを特定し，1 リー ドしか得られなかったバリアントをアーチファクトとし て除く。各バリアントをリード数の順にならべ，最もリー ド数の多いバリアントを putative allele とする。残りの バリアントについては，他の複数のバリアントの配列を 含むものは PCR キメラとして chimera に分類する。chimera に分類されないものは，それよりリード数の多い バリアントと比較し，最も類似度の高いバリアントとの 違いが 1–2 塩基であれば 1–2 bp diff，それ以上異なって いれば >2 bp diff に分類する。次のステップでは，2 回 のシークエンス結果を比較し，両方に存在しないバリア ントは putative artefact と判断する。最後のステップでは，

1–2 bp diff は他の putative artefact よりもリード数が多け れば putative allele として扱い，そうでなければ unclassified variant に分類する。>2 bp diff と chimera は，他の putative artefact よりもリード数が多いかどうか，または他 の個体で putative allele として検出されているかを基準 にして，putative allele，unclassified variant，putative artefact のいずれかに分類する。最終的に putative allele と unclassified variant を得られたバリアントとして使用す る。本手法も AVT 法と同様，アーチファクトは真の配 列に比べ頻度が低いという考えに基づいてリードを処理 している。また，アーチファクトを精度よく除くために バリアントを各分類に振り分ける条件を変更した改良法 も報告されている 11)。

- （4）Hierarchical clustering method（HC） 本法は，機械学習の手法を用いて配列を処理する方


法 12) であり，2013 年に Pavey らが報告している。統計 ソフト R を使用してシークエンスから得られたバリア

ントの階層的クラスタリングを行い，得られた樹形図の 最も深いnodeで2分割する。この時，得られたクラスター に含まれるリード数が基準以下であればアーチファクト として除く。残った各クラスターは，得られる樹形図の 最も深い枝の長さが基準値を超えるまで同様の処理を繰 り返し，最終的に残った配列を検出されたアレルとする。 各個体で検出されたアレルを統合したものをリファレン スとして，シークエンスで得られたリードを BLAST 解 析し，各アレルのリード数をカウントする。

（5）Degree of change method（DOC） 本法は 2014 年に Lighten らが報告した手法 13) である。

本手法では CNV モデルと DOC（Degree of change）基準 という 2 つの独自の手法を用いてタイピングを行う。本 報告では両手法とも，リード数が上位 10 位までのバリ アントを解析に使用している。ここで 10 位までを使用 したのは，解析対象であるグッピーの MHC class IIb の 座位数が最大 3 であるとの報告 14,15) を踏まえ，幅を持た せて 5 座位（10 アレル）決定すればよいと考えたため である。CNV モデルは式（1）により定義され，アレル 数や遺伝子座の数，CNV パターンを推定するために使 用する。

Eij =

Di E Ai

× E Nij

式（1）

Eij は個体 i におけるアレル j のカバレッジの期待値， Di は個体 i の上位 10 バリアントのカバレッジの実測値， E(Ai) は個体 i の全アレルのコピー数の期待値，E(Nij) は 個体 i におけるアレル j のコピー数の期待値である。例 えば上位 10 バリアントのカバレッジが 1000× で，一つ 目の座位にホモ接合のアレル 1（j1），二つ目の座位にヘ ミ接合のアレル 2（j2）が存在するモデルを想定した場合， それぞれのアレルのカバレッジの期待値は Ei1=(1000/3) ×2，Ei2=(1000/3)×1 となる。モデルの適合度は各アレル のカバレッジの期待値と実測値の差の二乗の総和で表 し，上位 2 モデルの F 検定を行う。有意差があれば最 も適合度の高いモデルを，なければより単純なモデルを 採用する。

真のバリアントとアーチファクトの境界を決定するた めに使用するのが DOC 基準である。順位 n 番目のバリ アントのリード数を Cn としたとき，n 番目の DOC は式

（2）により定義される。

DOCn =

Cn Cn + 1

∑C × 100 式（2）

この定義では次の順位のバリアントとのリード数の差 が大きいほど，DOC は大きな値を取ることになる。全 てのバリアントの DOC を計算し，最も高い DOC 値を 持つバリアント（群）を検出されたアレルとし，それ以 下のバリアントをアーチファクトと判断する。この手法 は真のアレルとアーチファクトの間にはリード数に大き な違いがあるという考え方を基に開発されており，DOC という独自に定義した基準を用いることにより，リード 数が大きく変化する境目となるバリアントを見つけてい る。また，本手法が他の手法と大きく異なる点として， 解析に必要なパラメーターを事前に一切決める必要が無 いことが挙げられる。これは，NGS のシークエンスエ ラーの頻度や特徴は，シークエンサーの種類だけでなく サンプルや実験手法にも依存すると考えられることか ら，異なるサンプルで統一したパラメーターを設定する ことはふさわしくないとの考えによるものである。

（6）Adjustable clustering method（AC） 本法は2016年にSebastianらが報告した手法16)である。

この手法では NGS のシークエンスエラーには偏りがあ り，同じエラーを有するリードが複数生じうるという前 提に基づき処理を行っている。まず得られた各バリアン トのリード数をカウントする。リード数が最も多いバリ アントについて，予想される PCR 産物と塩基数および open reading frame が一致していれば，これをこの個体の メジャーアレルである“dominant sequence”とする。以 降はリード数が多い順に各バリアントを dominant sequence と比較し，その差異が dominant sequence のシー クエンスエラーに起因するものと考えられる場合（イル ミナシークエンサー用のデフォルト条件はミスマッチ 1% 以内，挿入・欠失は 0.001% 以内）は dominant sequence のクラスターに加える。dominant sequence との差 異がシークエンスエラーによるものではないと考えられ るリードについては，それが dominant sequence に対し て一定の割合以上検出された場合，それを新たなメ ジャーアレルである“subdominant sequence”として新 規クラスターを形成させる。以上の処理を全てのリード について行った後，各クラスターに割り当てられたリー ドから最も頻度の高い配列を決定し，それを検出された アレルとする。この手法は AMPLISAS というウェブ上

の解析パイプラインが作られており，利用者は dominant sequence と比較する際のシークエンスエラー率等の諸条 件を変更することが可能である。

- （7）RNA-seq これまでの PCR ベースの手法とは大きく異なり，

RNA-seq から得られたデータを使用した MHC タイピン グ法を Demasius らが 2016 年に報告している 17)。まず，

RNA-seq により得られたリードを NGS 用マッピングソ フトウェア Bowtie でマッピングする。この報告で対象 としている動物種はウシであるが，そのリファレンスに は塩基配列データベースである IPD MHC（Immuno polymorphism Database MHC）から取得した古典的およ び非古典的 class I アレルの配列を使用している。この手 法では Bowtie でミスマッチ無くマッピングされるリー ドのみ使用する。マッピングされたリードでアレルの全 塩基がカバーされた場合のみ検出されたとみなし，カ バーされていない塩基が存在するアレルは候補から除外 される。ただし，ヒトと比べデータベースが充実してい ない動物種を対象としているため，新規アレルの存在を 想定する必要がある。そのため，次に 3 塩基ミスマッチ を許した緩い条件でマッピングを行い，各リードは最も マッピングクオリティが高いアレルに対してマッピング されたとみなして集計する。マッピングされたリードで 全塩基がカバーされたアレル，もしくは 5 bp 以内の一ヶ 所を除きカバーされたアレルを新規アレルとみなし，

Integrated Genome Viewer で可視化して，目視でその新 規配列を決定する。PCR ベースの解析では，使用した プライマーで増幅できないアレルは検出できないという 重要な問題が存在するが，RNA-seq では発現さえしてい れば原理的にはすべてのアレルが検出可能である。一方 で，RNA-seq は PCR ベースの解析に比べリード数が必 要となるためコストパフォーマンスは低下する。さらに， 他の発現量の大きい遺伝子に埋もれてしまい検出感度が 低下する可能性も否定できない。とはいえ，RNA-seq は 広く普及しているアプリケーションであるため，主たる 目的が発現量解析の場合に，同時に MHC タイピングも 実施するのであれば利便性は高い。

- （8）手法の比較 ヒト以外を対象とした代表的な MHC タイピング法を


紹介したが，いずれも解析対象となる動物種が異なるた め，文献だけから各手法の優劣を判断するのは難しい。

そ の よ う な 中，Biedrzycka ら が AVT，RA，DOC，AC の 4 手法を同じデータセットを用いて解析した結果を報 告 18) しているため，それを紹介したい。彼らは，リー ド数が結果に与える影響も合わせて評価するために，各 サンプルのリード数を 500–20,000 の間の 7 種類にダウ ンサンプリングし，各リード数について解析を行ってい る。その結果，2000 リードまでは AVT，TA，AC の結 果は 90% 以上一致したが，DOC は他の手法との一致率 が著しく低かった。一方，リード数を増やすと DOC と 他の手法との一致率は上昇し，20000 リード時には RA と 88%，AC とは 91% 一致した。この報告は，信頼性 のある結果を得るためにはリード数が重要であることを 示しているが，それ以上に重要なのは，異なる手法によ るタイピング結果が一致するのは 90% 程度という点で あろう。この一致率は解析する動物種や遺伝子領域によ り変化するものと思われるが，現状は“No MHC typing technique is perfect”19) であり，単一の手法だけに頼るの ではなく，様々な手法を組み合わせて検討する必要があ ることを示唆している。

4．今後の展望

ヒト以外の MHC タイピング法について代表的なもの を紹介したが，いまだに完璧なものは存在しない。NGS による MHC タイピングが困難な理由として，NGS の シークエンス精度が高くないことと，リード長が短いこ との 2 点が挙げられる。しかし近年，Pac Bio や MinION シークエンサーの登場により，リード長に関しては著し い進展がみられる。Phase ambiguity が課題である MHC タイピングにおいて，長いリードが得られることは非常 に重要である。NGS による MHC タイピングの歴史を振 り返ってみても，現在は市場から撤退した Roche 社の 454 シークエンサーが当初は主流であったのは，その当 時 454 が他のプラットフォームに比べ圧倒的にロング リードであったためであろう。現時点では，ロングリー ドタイプの NGS はショートリードタイプに比べると精 度が低いため，ロングリードタイプを用いる場合でも ショートリードタイプと組み合わせて MHC タイピング を行っている報告 20) も見られる。しかし，いずれロン グリードを第一選択として使用することがスタンダード になると思われる。我々は，NGS の更なる技術的進展 を待ちながらも，現在の技術で最大限の精度を引き出せ

るような動物 MHC タイピング手法の開発に取り組みた い。

利益相反：申告すべき事項なし

引用文献

- 1) Bontrop RE: Comparative genetics of MHC polymorphisms in different primate species: duplications and deletions. Hum Immunol 67, 388–397, doi:10.1016/j.humimm.2006.03.007 (2006).
- 2) Stuglik MT, Radwan J, Babik W: jMHC: software assistant for multilocus genotyping of gene families using next-generation amplicon sequencing. Mol Ecol Resour 11, 739–742, doi:10.1111/j.1755-0998.2011.02997.x (2011).
- 3) Edgar RC: MUSCLE: multiple sequence alignment with high accuracy and high throughput. Nucleic Acids Res 32, 1792–1797, doi:10.1093/nar/gkh340 (2004).
- 4) Shiina T, Yamada Y, Aarnink A, et al.: Discovery of novel MHCclass I alleles and haplotypes in Filipino cynomolgus macaques (Macaca fascicularis) by pyrosequencing and Sanger sequencing: Mafa-class I polymorphism. Immunogenetics 67, 563–578, doi: 10.1007/s00251-015-0867-9 (2015).
- 5) Galan M, Guivier E, Caraux G, et al.: A 454 multiplex sequencing method for rapid and reliable genotyping of highly polymorphic genes in large-scale studies. BMC Genomics 11, 296, doi:10.1186/1471-2164-11-296 (2010).
- 6) Zagalska-Neubauer M, Babik W, Stuglik M, et al.: 454 sequencing reveals extreme complexity of the class II Major Histocompatibility Complex in the collared flycatcher. BMC Evol Biol 10, 395, doi:10.1186/1471-2148-10-395 (2010).
- 7) Sepil I, Moghadam HK, Huchard E, et al.: Characterization and 454 pyrosequencing of major histocompatibility complex class I genes in the great tit reveal complexity in a passerine system. BMC Evol Biol 12, 68, doi:10.1186/1471-2148-12-68 (2012).
- 8) Huchard E, Albrecht C, Schliehe-Diecks S, et al.: Large-scale MHC class II genotyping of a wild lemur population by next generation sequencing. Immunogenetics 64, 895–913, doi:10. 1007/s00251-012-0649-6 (2012).
- 9) Lighten J, van Oosterhout C, Bentzen P: Critical review of NGS analyses for de novo genotyping multigene families. Mol Ecol 23, 3957–3972, doi:10.1111/mec.12843 (2014).
- 10) Sommer S, Courtiol A, Mazzoni CJ: MHC genotyping of nonmodel organisms using next-generation sequencing: a new methodology to deal with artefacts and allelic dropout. BMC Genomics 14, 542, doi:10.1186/1471-2164-14-542 (2013).
- 11) Grogan KE, McGinnis GJ, Sauther ML, et al.: Next-generation genotyping of hypervariable loci in many individuals of a nonmodel species: technical and theoretical implications. BMC Genomics 17, 204, doi:10.1186/s12864-016-2503-y (2016).
- 12) Pavey SA, Sevellec M, Adam W, et al.: Nonparallelism in


- MHCIIβ diversity accompanies nonparallelism in pathogen infection of lake whitefish (Coregonus clupeaformis) species pairs as revealed by next-generation sequencing. Mol Ecol 22, 3833– 3849, doi:10.1111/mec.12358 (2013).
- 13) Lighten J, van Oosterhout C, Paterson IG, et al.: Ultra-deep Illumina sequencing accurately identifies MHC class IIb alleles and provides evidence for copy number variation in the guppy (Poecilia reticulata). Mol Ecol Resour 14, 753–767, doi:10.1111/ 1755-0998.12225 (2014).
- 14) van Oosterhout C, Joyce DA, Cummings SM: Evolution of MHC class IIB in the genome of wild and ornamental guppies, Poecilia reticulata. Heredity (Edinb) 97, 111–118, doi:10.1038/sj. hdy.6800843 (2006).
- 15) Van Oosterhout C, Joyce DA, Cummings SM, et al.: Balancing selection, random genetic drift, and genetic variation at the major histocompatibility complex in two wild populations of guppies (Poecilia reticulata). Evolution 60, 2562–2574 (2006).
- 16) Sebastian A, Herdegen M, Migalska M, et al.: AMPLISAS: a web server for multilocus genotyping using next-generation amplicon sequencing data. Mol Ecol Resour 16, 498–510, doi:10.


- 1111/1755-0998.12453 (2016).
- 17) Demasius W, Weikard R, Hadlich F, et al.: A novel RNAseqassisted method for MHC class I genotyping in a non-model species applied to a lethal vaccination-induced alloimmune disease. BMC Genomics 17, 365, doi:10.1186/s12864-016-2688-0

(2016).

- 18) Biedrzycka A, Sebastian A, Migalska M, et al.: Testing genotyping strategies for ultra-deep sequencing of a co-amplifying gene family: MHC class I in a passerine bird. Mol Ecol Resour 17, 642–655, doi:10.1111/1755-0998.12612 (2017).
- 19) Knapp LA: Denaturing gradient gel electrophoresis and its use in the detection of major histocompatibility complex polymorphism. Tissue Antigens 65, 211–219, doi:10.1111/j.1399-0039. 2005.00368.x (2005).
- 20) Fuselli S, Baptista RP, Panziera A, et al.: A new hybrid approach for MHC genotyping: high-throughput NGS and long read MinION nanopore sequencing, with application to the non-model vertebrate Alpine chamois (Rupicapra rupicapra). Heredity (Edinb) 121, 293–303, doi:10.1038/s41437-018-0070-5 (2018).


# Non-human MHC genotyping methods using next generation sequencing

Kousuke Tanimoto1), Taeko K Naruse2), Akinori Kimura2)

1)Genome Laboratory, Medical Research Institute, Tokyo Medical and Dental University (TMDU) 2)Department of Molecular Pathogenesis, Medical Research Institute, Tokyo Medical and Dental University (TMDU)

Genotyping methods for non-human MHC by using next generation sequencing (NGS) require different approaches from the HLA genotyping, because the structure of non-human MHC genes is quite different from the human MHC and lack of sufficient reference information. In this review, we will introduce representative NGS-based MHC genotyping methods for non-human species, focusing on data analyses of sequence data obtained for non-human MHC.

Key Words: next generation sequencing (NGS), MHC genotyping, bioinformatics

©2019 日本組織適合性学会

