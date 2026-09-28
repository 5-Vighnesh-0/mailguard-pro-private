"""
ml_spam_classifier.py — Machine Learning based spam detection.

Uses Naive Bayes classifier trained on known spam/ham datasets.
"""

import logging
from typing import Dict, List

logger = logging.getLogger(__name__)

# Try to import sklearn (optional dependency)
try:
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.naive_bayes import MultinomialNB
    from sklearn.pipeline import Pipeline  # noqa: F401 (part of the availability check)

    SKLEARN_AVAILABLE = True
except ImportError:
    SKLEARN_AVAILABLE = False
    logger.warning("scikit-learn not installed. ML spam detection disabled.")


# Small training dataset (in production, use larger dataset)
SPAM_EXAMPLES = [
    "Congratulations you won the lottery claim your prize now",
    "Urgent action required your account will be suspended",
    "Free money guaranteed no risk click here now",
    "You have been selected for exclusive offer act fast",
    "Wire transfer needed immediately for inheritance claim",
    "Your password expires today update your information",
    "Bitcoin investment opportunity guaranteed returns",
    "Limited time offer buy now before it's gone",
]

HAM_EXAMPLES = [
    "Meeting agenda for Monday team sync",
    "Project report attached for your review",
    "Lunch order confirmation for tomorrow",
    "Quarterly budget summary and analysis",
    "Customer feedback from last week survey",
    "Invoice payment received thank you",
    "Schedule for next week onboarding session",
    "Documentation updates and code review notes",
]


class MLSpamClassifier:
    """Naive Bayes spam classifier."""

    def __init__(self):
        self.model = None
        self.vectorizer = None
        self.trained = False

        if SKLEARN_AVAILABLE:
            self._train_initial_model()

    def _train_initial_model(self):
        """Train on initial small dataset."""
        try:
            texts = SPAM_EXAMPLES + HAM_EXAMPLES
            labels = [1] * len(SPAM_EXAMPLES) + [0] * len(HAM_EXAMPLES)

            self.vectorizer = TfidfVectorizer(stop_words="english", max_features=1000)
            X = self.vectorizer.fit_transform(texts)

            self.model = MultinomialNB()
            self.model.fit(X, labels)

            self.trained = True
            logger.info("ML spam classifier trained on initial dataset")
        except Exception as e:
            logger.error(f"Could not train ML model: {e}")
            self.trained = False

    def predict(self, email_text: str) -> Dict:
        """
        Predict if email is spam.

        Returns:
            Dict with spam_probability and verdict
        """
        if not self.trained:
            return {
                "spam_probability": 0,
                "verdict": "unknown",
                "confidence": 0,
            }

        try:
            X = self.vectorizer.transform([email_text])
            probabilities = self.model.predict_proba(X)[0]
            spam_probability = probabilities[1] if len(probabilities) > 1 else 0

            if spam_probability > 0.7:
                verdict = "likely_spam"
                confidence = spam_probability
            elif spam_probability > 0.5:
                verdict = "suspicious"
                confidence = spam_probability
            else:
                verdict = "likely_genuine"
                confidence = 1 - spam_probability

            return {
                "spam_probability": round(spam_probability * 100, 1),
                "verdict": verdict,
                "confidence": round(confidence * 100, 1),
            }
        except Exception as e:
            logger.error(f"Prediction error: {e}")
            return {"spam_probability": 0, "verdict": "error", "confidence": 0}

    def retrain(self, texts: List[str], labels: List[int]):
        """Retrain with more data."""
        if not SKLEARN_AVAILABLE:
            return

        try:
            all_texts = SPAM_EXAMPLES + HAM_EXAMPLES + texts
            all_labels = [1] * len(SPAM_EXAMPLES) + [0] * len(HAM_EXAMPLES) + labels

            self.vectorizer = TfidfVectorizer(stop_words="english", max_features=2000)
            X = self.vectorizer.fit_transform(all_texts)
            self.model = MultinomialNB()
            self.model.fit(X, all_labels)
            self.trained = True
            logger.info(f"Model retrained with {len(texts)} new examples")
        except Exception as e:
            logger.error(f"Retraining failed: {e}")


# Global instance
ml_classifier = MLSpamClassifier()
