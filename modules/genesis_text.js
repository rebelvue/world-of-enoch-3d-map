/* World of Enoch - Genesis modules, scripture (public domain).
 * KJV (King James Version, 1769 text) and 1 Enoch in R. H. Charles, The Book of Enoch (SPCK 1917).
 * window.ENOCH_GENESIS_TEXT[id] = { b: book, c: "chapter:verse", s: source, t: text }; ref text is built by ENOCH_GENESIS.ref().
 */
(function () {
  var K = "KJV", E = "R. H. Charles 1917";
  var S = window.ENOCH_GENESIS_TEXT = {
    // Genesis 1
    gen1_1: ["Genesis", "1:1", K, "In the beginning God created the heaven and the earth."],
    gen1_2: ["Genesis", "1:2", K, "And the earth was without form, and void; and darkness was upon the face of the deep. And the Spirit of God moved upon the face of the waters."],
    gen1_3: ["Genesis", "1:3", K, "And God said, Let there be light: and there was light."],
    gen1_4: ["Genesis", "1:4", K, "And God saw the light, that it was good: and God divided the light from the darkness."],
    gen1_5: ["Genesis", "1:5", K, "And God called the light Day, and the darkness he called Night. And the evening and the morning were the first day."],
    gen1_6: ["Genesis", "1:6", K, "And God said, Let there be a firmament in the midst of the waters, and let it divide the waters from the waters."],
    gen1_7: ["Genesis", "1:7", K, "And God made the firmament, and divided the waters which were under the firmament from the waters which were above the firmament: and it was so."],
    gen1_8: ["Genesis", "1:8", K, "And God called the firmament Heaven. And the evening and the morning were the second day."],
    gen1_9: ["Genesis", "1:9", K, "And God said, Let the waters under the heaven be gathered together unto one place, and let the dry land appear: and it was so."],
    gen1_10: ["Genesis", "1:10", K, "And God called the dry land Earth; and the gathering together of the waters called he Seas: and God saw that it was good."],
    gen1_11: ["Genesis", "1:11", K, "And God said, Let the earth bring forth grass, the herb yielding seed, and the fruit tree yielding fruit after his kind, whose seed is in itself, upon the earth: and it was so."],
    gen1_13: ["Genesis", "1:13", K, "And the evening and the morning were the third day."],
    gen1_14: ["Genesis", "1:14", K, "And God said, Let there be lights in the firmament of the heaven to divide the day from the night; and let them be for signs, and for seasons, and for days, and years:"],
    gen1_16: ["Genesis", "1:16", K, "And God made two great lights; the greater light to rule the day, and the lesser light to rule the night: he made the stars also."],
    gen1_17: ["Genesis", "1:17", K, "And God set them in the firmament of the heaven to give light upon the earth,"],
    gen1_19: ["Genesis", "1:19", K, "And the evening and the morning were the fourth day."],
    gen1_20: ["Genesis", "1:20", K, "And God said, Let the waters bring forth abundantly the moving creature that hath life, and fowl that may fly above the earth in the open firmament of heaven."],
    gen1_21: ["Genesis", "1:21", K, "And God created great whales, and every living creature that moveth, which the waters brought forth abundantly, after their kind, and every winged fowl after his kind: and God saw that it was good."],
    gen1_23: ["Genesis", "1:23", K, "And the evening and the morning were the fifth day."],
    gen1_24: ["Genesis", "1:24", K, "And God said, Let the earth bring forth the living creature after his kind, cattle, and creeping thing, and beast of the earth after his kind: and it was so."],
    gen1_27: ["Genesis", "1:27", K, "So God created man in his own image, in the image of God created he him; male and female created he them."],
    gen1_31: ["Genesis", "1:31", K, "And God saw every thing that he had made, and, behold, it was very good. And the evening and the morning were the sixth day."],
    // Genesis 7-8
    gen7_11: ["Genesis", "7:11", K, "In the six hundredth year of Noah's life, in the second month, the seventeenth day of the month, the same day were all the fountains of the great deep broken up, and the windows of heaven were opened."],
    gen7_12: ["Genesis", "7:12", K, "And the rain was upon the earth forty days and forty nights."],
    gen7_17: ["Genesis", "7:17", K, "And the flood was forty days upon the earth; and the waters increased, and bare up the ark, and it was lift up above the earth."],
    gen7_18: ["Genesis", "7:18", K, "And the waters prevailed, and were increased greatly upon the earth; and the ark went upon the face of the waters."],
    gen7_19: ["Genesis", "7:19", K, "And the waters prevailed exceedingly upon the earth; and all the high hills, that were under the whole heaven, were covered."],
    gen7_20: ["Genesis", "7:20", K, "Fifteen cubits upward did the waters prevail; and the mountains were covered."],
    gen7_24: ["Genesis", "7:24", K, "And the waters prevailed upon the earth an hundred and fifty days."],
    gen8_2: ["Genesis", "8:2", K, "The fountains also of the deep and the windows of heaven were stopped, and the rain from heaven was restrained;"],
    gen8_3: ["Genesis", "8:3", K, "And the waters returned from off the earth continually: and after the end of the hundred and fifty days the waters were abated."],
    gen8_4: ["Genesis", "8:4", K, "And the ark rested in the seventh month, on the seventeenth day of the month, upon the mountains of Ararat."],
    gen8_5: ["Genesis", "8:5", K, "And the waters decreased continually until the tenth month: in the tenth month, on the first day of the month, were the tops of the mountains seen."],
    gen8_6: ["Genesis", "8:6", K, "And it came to pass at the end of forty days, that Noah opened the window of the ark which he had made:"],
    gen8_7: ["Genesis", "8:7", K, "And he sent forth a raven, which went forth to and fro, until the waters were dried up from off the earth."],
    gen8_11: ["Genesis", "8:11", K, "And the dove came in to him in the evening; and, lo, in her mouth was an olive leaf pluckt off: so Noah knew that the waters were abated from off the earth."],
    gen8_13: ["Genesis", "8:13", K, "And it came to pass in the six hundred and first year, in the first month, the first day of the month, the waters were dried up from off the earth: and Noah removed the covering of the ark, and looked, and, behold, the face of the ground was dry."],
    gen8_14: ["Genesis", "8:14", K, "And in the second month, on the seven and twentieth day of the month, was the earth dried."],
    // storehouses
    job38_22: ["Job", "38:22", K, "Hast thou entered into the treasures of the snow? or hast thou seen the treasures of the hail,"],
    ps135_7: ["Psalm", "135:7", K, "He causeth the vapours to ascend from the ends of the earth; he maketh lightnings for the rain; he bringeth the wind out of his treasuries."],
    en41_4: ["1 Enoch", "41:4", E, "And there I saw closed chambers out of which the winds are divided, the chamber of the hail and winds, the chamber of the mist, and of the clouds, and the cloud thereof hovers over the earth from the beginning of the world."],
    en60_12: ["1 Enoch", "60:12", E, "And the chambers of the winds, and how the winds are divided, and how they are weighed, and (how) the portals of the winds are reckoned, each according to the power of the wind..."],
    en60_17: ["1 Enoch", "60:17", E, "And the spirit of the hoar-frost is his own angel, and the spirit of the hail is a good angel."],
    en60_18: ["1 Enoch", "60:18", E, "And the spirit of the snow has forsaken his chambers on account of his strength--There is a special spirit therein, and that which ascends from it is like smoke, and its name is frost."],
    en60_19: ["1 Enoch", "60:19", E, "And the spirit of the mist is not united with them in their chambers, but it has a special chamber; for its course is glorious both in light and in darkness, and in winter and in summer, and in its chamber is an angel."],
    en60_20: ["1 Enoch", "60:20", E, "And the spirit of the dew has its dwelling at the ends of the heaven, and is connected with the chambers of the rain, and its course is in winter and summer: and its clouds and the clouds of the mist are connected, and the one gives to the other."],
    en60_21: ["1 Enoch", "60:21", E, "And when the spirit of the rain goes forth from its chamber, the angels come and open the chamber and lead it out, and when it is diffused over the whole earth it unites with the water on the earth."],
    en69_23: ["1 Enoch", "69:23", E, "And there are preserved the voices of the thunder and the light of the lightnings: and there are preserved the chambers of the hail and the chambers of the hoarfrost, and the chambers of the mist, and the chambers of the rain and the dew."],
    en76_1: ["1 Enoch", "76:1", E, "And at the ends of the earth I saw twelve portals open to all the quarters (of the heaven), from which the winds go forth and blow over the earth."],
    en76_2: ["1 Enoch", "76:2", E, "Three of them are open on the face (i.e. the east) of the heavens, and three in the west, and three on the right (i.e. the south) of the heaven, and three on the left (i.e. the north)."],
    en76_6: ["1 Enoch", "76:6", E, "And through the second portal in the middle comes what is fitting, and from it there come rain and fruitfulness and prosperity and dew; and through the third portal which lies toward the north come cold and drought."],
    en76_8: ["1 Enoch", "76:8", E, "And through the middle portal next to it there come forth fragrant smells, and dew and rain, and prosperity and health."],
    en76_11: ["1 Enoch", "76:11", E, "And from the middle portal come in a direct direction health and rain and dew and prosperity; and through the third portal in the west come cloud and hoar-frost, and snow and rain, and dew and locusts."],
    en76_12: ["1 Enoch", "76:12", E, "And after these [four] are the west winds: through the first portal adjoining the north come forth dew and hoar-frost, and cold and snow and frost."],
    // cross section
    gen1_7b: ["Genesis", "1:7", K, "...the waters which were under the firmament from the waters which were above the firmament..."],
    sam1_2_8: ["1 Samuel", "2:8", K, "...for the pillars of the earth are the LORD'S, and he hath set the world upon them."],
    job9_6: ["Job", "9:6", K, "Which shaketh the earth out of her place, and the pillars thereof tremble."],
    ps104_5: ["Psalm", "104:5", K, "Who laid the foundations of the earth, that it should not be removed for ever."],
    ps24_2: ["Psalm", "24:2", K, "For he hath founded it upon the seas, and established it upon the floods."],
    ps136_6: ["Psalm", "136:6", K, "To him that stretched out the earth above the waters: for his mercy endureth for ever."],
    ex20_4: ["Exodus", "20:4", K, "...or that is in the earth beneath, or that is in the water under the earth:"],
    prov8_28: ["Proverbs", "8:28", K, "When he established the clouds above: when he strengthened the fountains of the deep:"],
    en69_17: ["1 Enoch", "69:17", E, "And through it the earth was founded upon the water, And from the secret recesses of the mountains come beautiful waters, From the creation of the world and unto eternity."],
    en22_1: ["1 Enoch", "22:1", E, "And thence I went to another place, and he showed me in the west another great and high mountain [and] of hard rock."],
    en22_2: ["1 Enoch", "22:2", E, "And there were four hollow places in it, deep and very smooth: three of them were dark and one bright; and there was a fountain of water in its midst."],
    en22_3: ["1 Enoch", "22:3", E, "These hollow places have been created for this very purpose, that the spirits of the souls of the dead should assemble therein, yea that all the souls of the children of men should assemble here."],
    en22_9: ["1 Enoch", "22:9", E, "These three have been made that the spirits of the dead might be separated. And this division has been made for the spirits of the righteous, in which there is the bright spring of water."],
    en20_2: ["1 Enoch", "20:2", E, "Uriel, one of the holy angels, who is over the world and over Tartarus."],
    pet2_2_4: ["2 Peter", "2:4", K, "For if God spared not the angels that sinned, but cast them down to hell, and delivered them into chains of darkness, to be reserved unto judgment;"],
    // expeditions
    job26_10: ["Job", "26:10", K, "He hath compassed the waters with bounds, until the day and night come to an end."],
    job38_29: ["Job", "38:29-30", K, "Out of whose womb came the ice? and the hoary frost of heaven, who hath gendered it? The waters are hid as with a stone, and the face of the deep is frozen."],
    ps74_16: ["Psalm", "74:16-17", K, "The day is thine, the night also is thine: thou hast prepared the light and the sun. Thou hast set all the borders of the earth: thou hast made summer and winter."],
    job38_16: ["Job", "38:16", K, "Hast thou entered into the springs of the sea? or hast thou walked in the search of the depth?"],
    ps107_24: ["Psalm", "107:24", K, "These see the works of the LORD, and his wonders in the deep."],
    job38_4: ["Job", "38:4", K, "Where wast thou when I laid the foundations of the earth? declare, if thou hast understanding."]
  };
  for (var k in S) { var a = S[k]; S[k] = { b: a[0], c: a[1], s: a[2], t: a[3] }; }
})();
(function () {
  var G = window.ENOCH_GENESIS = window.ENOCH_GENESIS || {};
  var BRO = { "Genesis": "Geneza", "Job": "Iov", "Psalm": "Psalmul", "1 Enoch": "1 Enoh", "2 Peter": "2 Petru", "1 Samuel": "1 Samuel", "Exodus": "Exodul", "Proverbs": "Proverbele" };
  G.ref = function (q) {
    if (!q || !q.b) return "";
    var l = G.langCode ? G.langCode() : "en", b = (window.ENOCH_I18N && G.t) ? G.t("book." + q.b, l === "ro" ? (BRO[q.b] || q.b) : q.b) : (l === "ro" ? (BRO[q.b] || q.b) : q.b);
    return b + " " + q.c + " (" + q.s + ")";
  };
  G.quote = function (ids) {
    var S = window.ENOCH_GENESIS_TEXT || {}, tx = [], rf = [];
    ids.forEach(function (id) { var q = S[id]; if (!q) return; tx.push(q.t); rf.push(G.ref(q)); });
    return { text: "\u201c" + tx.join(" ") + "\u201d", ref: rf.join(" \u00b7 ") };
  };
})();
