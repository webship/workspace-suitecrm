@site
Feature: The cases of the CRM
  A first feature of a SuiteCRM site of the Webship Workspace, placed by the testing setup: a user reads the case list
  and a sample case's thread, and works a case of its own, which goes after the scenario. It passes on a site built
  with --install --add-users --sample-content; add your own features beside it.

  Scenario: A user reads the case list and a sample case
    Given I am a logged in user with the "developer" user
    When I open the case list
    Then the case list should show "Exported reports have no date"
    And the case list should not show "The release checklist of the site"
    When I open the case "The login page does not keep the user name"
    Then the status of the case should be "Assigned"
    And the case should show the update "The session cookie is set too late." by "Owner Test"

  Scenario: A user works a case of its own
    Given there is a case "Webship test site"
    And I am a logged in user with the "developer" user
    When I open the case "Webship test site"
    And I post the update "Looked at it" on the case
    Then the case should show the update "Looked at it" by "Developer Test"
    When I set the status of the case to "Closed"
    Then the status of the case should be "Closed"
