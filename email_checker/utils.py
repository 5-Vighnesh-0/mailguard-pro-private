"""
utils.py — Small helper functions used across the project.

Nothing here is specific to SPF, DKIM, or DMARC.
It's just the toolbox everyone shares.
"""


def validate_domain(domain: str) -> bool:
    """
    Check if a domain looks valid.

    Returns True if the domain passes basic checks,
    False otherwise.

    Examples:
        validate_domain("google.com") -> True
        validate_domain("not a domain") -> False
        validate_domain("") -> False
    """

    # If it's empty, or not text, it's invalid
    if not domain or not isinstance(domain, str):
        return False

    # Remove spaces from the beginning and end
    domain = domain.strip()

    # If there are spaces inside, it's invalid
    if " " in domain:
        return False

    # If there's no dot, it's invalid
    if "." not in domain:
        return False

    # If it's shorter than 4 characters, it's invalid
    if len(domain) < 4:
        return False

    return True


def format_score(score: int, max_score: int) -> str:
    """
    Turn a score into a percentage string.

    Example:
        format_score(35, 40) -> "87.5%"
    """

    if max_score == 0:
        return "0.0%"

    percentage = (score / max_score) * 100
    return f"{percentage:.1f}%"


def get_grade(score: int, max_score: int = 100) -> str:
    """
    Turn a score into a letter grade.

    Scale:
        90-100% -> A
        80-89%  -> B
        70-79%  -> C
        60-69%  -> D
        below 60% -> F
    """

    if max_score == 0:
        return "F"

    percentage = (score / max_score) * 100

    if percentage >= 90:
        return "A"
    elif percentage >= 80:
        return "B"
    elif percentage >= 70:
        return "C"
    elif percentage >= 60:
        return "D"
    else:
        return "F"
