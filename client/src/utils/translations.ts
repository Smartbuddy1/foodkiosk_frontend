export const translations: Record<string, Record<string, string>> = {
  Hindi: {
    "UPI Payment": "UPI भुगतान",
    "Scan & pay": "स्कैन करके भुगतान करें",
    "Checking payment": "भुगतान की जाँच हो रही है",
    "Generating UPI QR…": "UPI QR बन रहा है…",
    "QR expires in": "QR की शेष अवधि",
    "Cancel payment": "भुगतान रद्द करें",
    "Reload QR image": "QR फिर से लोड करें",
    "Open any UPI app and scan this QR. Your token will appear automatically.": "किसी भी UPI ऐप से यह QR स्कैन करें। भुगतान की पुष्टि के बाद टोकन अपने आप दिखेगा।",
    "Please wait while we confirm your payment.": "कृपया भुगतान की पुष्टि होने तक प्रतीक्षा करें।",
    "Checking with Razorpay again. If you paid, please don’t pay twice.": "भुगतान की जाँच फिर से हो रही है। अगर पैसे कट गए हैं तो दोबारा भुगतान न करें।",
    "Tap to Start": "शुरू करने के लिए टैप करें",
    "Select Language": "भाषा चुनें",
    "Choose Order Type": "ऑर्डर प्रकार चुनें",
    "Back": "पीछे",
    "Dine In": "यहीं खाएं",
    "Takeaway": "पैक करें",
    "Menu": "मेनू",
    "Search": "खोजें",
    "All": "सभी",
    "Add": "जोड़ें",
    "Out": "खत्म",
    "items": "आइटम",
    "Cart": "कार्ट",
    "Order Review": "ऑर्डर की समीक्षा",
    "Review": "समीक्षा",
    "Remove": "हटाएं",
    "Coupon": "कूपन",
    "Continue to Payment": "भुगतान के लिए आगे बढ़ें",
    "Payment": "भुगतान",
    "Card": "कार्ड",
    "UPI": "यूपीआई",
    "Cash": "नकद",
    "Summary": "सारांश",
    "Pay": "भुगतान करें",
    "Processing": "प्रोसेस हो रहा है...",
    "Order Token": "ऑर्डर टोकन",
    "Total": "कुल",
    "Estimated wait time: 8-12 minutes": "अनुमानित प्रतीक्षा समय: 8-12 मिनट"
  }
};

export function getTranslation(language: string, text: string): string {
  if (language === "English") return text;
  return translations[language]?.[text] ?? text;
}
