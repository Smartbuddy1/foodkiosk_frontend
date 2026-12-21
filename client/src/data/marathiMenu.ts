// Only the built-in sample menu has translated names and descriptions.
const menu: Record<string, string> = {
  Burgers: "बर्गर",
  Wraps: "रॅप्स",
  Sides: "सोबतचे पदार्थ",
  Drinks: "पेये",
  Combos: "कॉम्बो",
  Desserts: "गोड पदार्थ",
  "BiteCraft Signature Beast": "बाइटक्राफ्ट सिग्नेचर बीस्ट",
  "Double house-blend grilled patties with vintage cheddar, caramelised onions, hand-pickled gherkins, fresh crunch lettuce, and house signature sauce.":
    "दोन ग्रिल्ड पॅटी, चेडर चीज, परतलेला कांदा, लोणच्यातील काकडी, कुरकुरीत लेट्यूस आणि खास सॉस.",
  "Truffle Mushroom & Veg Craft": "ट्रफल मशरूम आणि व्हेज क्राफ्ट",
  "Crisp artisanal vegetable patty, infused with wild truffle mayo, vine-ripened tomatoes, and wild rocket.":
    "कुरकुरीत भाज्यांची पॅटी, ट्रफल मेयो, पिकलेले टोमॅटो आणि रॉकेटची पाने.",
  "Smoked Paneer & Pepper Craft Wrap": "स्मोक्ड पनीर आणि भोपळी मिरची रॅप",
  "Tandoori smoked cottage cheese cubes, grilled bell peppers, fresh garden greens, and mint greek-yoghurt dressing in a charred tortilla wrap.":
    "भाजलेल्या टॉर्टियामध्ये तंदुरी पनीर, भाजलेली भोपळी मिरची, ताज्या पालेभाज्या आणि पुदिना-दही ड्रेसिंग.",
  "Fiery Chipotle Chicken Wrap": "तिखट चिपोटले चिकन रॅप",
  "Crispy buttermilk-fried chicken breast strips, pickled red onions, butterhead lettuce, and house-made smoky chipotle sauce.":
    "ताकात मुरवून तळलेले कुरकुरीत चिकन, लोणच्यातील लाल कांदा, लेट्यूस आणि स्मोकी चिपोटले सॉस.",
  "Rustic Sea Salt Fries": "सी सॉल्ट फ्राइज",
  "Thick-cut skin-on rustic potatoes, lightly salted with pink Himalayan sea salt and rosemary dust.":
    "सालीसह बटाट्याचे जाड काप, गुलाबी हिमालयीन मीठ आणि रोझमेरी.",
  "House Brewed Cola": "खास कोला",
  "Refreshing draft cola brewed with organic cane sugar and a hint of lime.":
    "सेंद्रिय साखर आणि लिंबाची चव असलेला थंडगार कोला.",
  "BiteCraft Signature Combo": "बाइटक्राफ्ट सिग्नेचर कॉम्बो",
  "Your choice of Signature Craft Burger served with rustic sea-salt fries and a draft house cola.":
    "तुमच्या आवडीचा सिग्नेचर बर्गर, सी सॉल्ट फ्राइज आणि खास कोला.",
  "Belgian Chocolate Fudge Velvet": "बेल्जियन चॉकलेट फज वेल्वेट",
  "Gourmet soft-serve vanilla bean ice cream loaded with warm Belgian chocolate fudge and toasted almond shavings.":
    "व्हॅनिला आइस्क्रीमवर गरम बेल्जियन चॉकलेट फज आणि भाजलेल्या बदामाचे काप.",
  Regular: "नियमित",
  Medium: "मध्यम",
  Large: "मोठा",
  "Large Meal": "मोठी मील",
  gluten: "ग्लुटेन",
  dairy: "दुग्धजन्य पदार्थ",
  egg: "अंडे",
  "Extra Patty": "अतिरिक्त पॅटी",
  "Cheese Slice": "चीज स्लाइस",
  "Smoky Sauce": "स्मोकी सॉस",
  "Extra Sauce": "अतिरिक्त सॉस",
  "Extra Paneer": "अतिरिक्त पनीर",
  Cheese: "चीज",
  "Extra Chicken": "अतिरिक्त चिकन",
  "Peri Peri Mix": "पेरी पेरी मसाला",
  "Cheese Dip": "चीज डिप",
  "Peri Peri Fries": "पेरी पेरी फ्राइज",
  "Extra Chocolate": "अतिरिक्त चॉकलेट",
  "Nut Crunch": "नट क्रंच",
};

export function marathiMenu(text: string) {
  return Object.prototype.hasOwnProperty.call(menu, text) ? menu[text] : text;
}
